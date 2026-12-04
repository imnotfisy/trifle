-- =====================================================================
-- Trifle — Supabase schema
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- It is safe to run more than once.
-- =====================================================================

-- ---------- helpers -------------------------------------------------

create or replace function public.is_reserved_username(p text)
returns boolean language sql immutable as $$
  select lower(p) = any (array[
    'admin','api','app','login','signup','signin','edit','dashboard','settings','trifle',
    'about','terms','privacy','help','support','www','static','assets','u','me','root',
    'null','undefined','home','index','auth','billing','blog','contact'
  ]);
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- tables --------------------------------------------------

create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  username       text not null unique,
  display_name   text not null default '',
  bio            text not null default '',
  avatar_url     text,
  theme          jsonb not null default '{}'::jsonb,
  socials        jsonb not null default '[]'::jsonb,
  seo_title      text,
  seo_description text,
  onboarded      boolean not null default false,
  views          bigint not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint username_format       check (username ~ '^[a-z0-9_.]{3,30}$'),
  constraint username_not_reserved check (not public.is_reserved_username(username)),
  constraint display_name_len      check (char_length(display_name) <= 60),
  constraint bio_len               check (char_length(bio) <= 280),
  constraint seo_title_len         check (seo_title is null or char_length(seo_title) <= 70),
  constraint seo_description_len   check (seo_description is null or char_length(seo_description) <= 200),
  constraint avatar_https          check (avatar_url is null or avatar_url ~* '^https://'),
  constraint theme_size            check (pg_column_size(theme) < 20000),
  constraint socials_size          check (pg_column_size(socials) < 20000)
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.links (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  type        text not null default 'link' check (type in ('link','header','embed')),
  title       text not null default '',
  url         text not null default '',
  icon        text,
  thumbnail   text,
  position    integer not null default 0,
  active      boolean not null default true,
  starts_at   timestamptz,
  ends_at     timestamptz,
  highlight   boolean not null default false,
  featured    boolean not null default false,
  clicks      bigint not null default 0,
  created_at  timestamptz not null default now(),
  constraint title_len   check (char_length(title) <= 120),
  constraint icon_len    check (icon is null or char_length(icon) <= 8),
  -- Only real web / mail / phone links: blocks javascript: and data: URLs at the database level.
  constraint url_scheme  check (url = '' or url ~* '^(https?://|mailto:|tel:)'),
  constraint url_len     check (char_length(url) <= 2048),
  constraint thumb_https check (thumbnail is null or thumbnail ~* '^https://')
);
create index if not exists links_user_position on public.links (user_id, position);

create table if not exists public.events (
  id          bigint generated always as identity primary key,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  link_id     uuid references public.links(id) on delete set null,
  type        text not null check (type in ('view','click')),
  referrer    text,
  created_at  timestamptz not null default now()
);
create index if not exists events_profile_time on public.events (profile_id, created_at);

-- ---------- table privileges ---------------------------------------
-- Newer Supabase projects don't auto-grant API access to new tables, so grant it explicitly.
-- (Row Level Security below still decides which rows each person can touch.)

grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.links to anon, authenticated;
grant insert, update, delete on public.links to authenticated;
grant select on public.events to authenticated;

-- ---------- row level security -------------------------------------

alter table public.profiles enable row level security;
alter table public.links    enable row level security;
alter table public.events   enable row level security;

-- profiles: anyone can read (it's a public page), only the owner can write
drop policy if exists "profiles are public"  on public.profiles;
drop policy if exists "owner inserts profile" on public.profiles;
drop policy if exists "owner updates profile" on public.profiles;
create policy "profiles are public"   on public.profiles for select using (true);
create policy "owner inserts profile" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "owner updates profile" on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- links: public sees active links, owner sees and manages all of theirs
drop policy if exists "active links are public" on public.links;
drop policy if exists "owner inserts links"     on public.links;
drop policy if exists "owner updates links"     on public.links;
drop policy if exists "owner deletes links"     on public.links;
create policy "active links are public" on public.links for select using (active or auth.uid() = user_id);
create policy "owner inserts links" on public.links for insert to authenticated with check (auth.uid() = user_id);
create policy "owner updates links" on public.links for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner deletes links" on public.links for delete to authenticated using (auth.uid() = user_id);

-- events: only the owner can read their own analytics; nobody writes directly
-- (inserts happen through the track_* functions below)
drop policy if exists "owner reads events" on public.events;
create policy "owner reads events" on public.events for select to authenticated using (auth.uid() = profile_id);

-- ---------- new users get a profile automatically ------------------

create or replace function public.create_profile_for(p_uid uuid, p_email text, p_meta jsonb)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare
  base text;
  candidate text;
  result public.profiles;
begin
  base := lower(regexp_replace(coalesce(split_part(p_email, '@', 1), ''), '[^a-z0-9_]', '', 'g'));
  if char_length(base) < 3 then base := base || 'user'; end if;
  base := left(base, 20);
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate)
        or public.is_reserved_username(candidate) loop
    candidate := base || (floor(random() * 9000) + 1000)::int::text;
  end loop;

  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    p_uid, candidate,
    left(coalesce(p_meta ->> 'full_name', p_meta ->> 'name', base), 60),
    case when (p_meta ->> 'avatar_url') ~* '^https://' then p_meta ->> 'avatar_url' end
  )
  on conflict (id) do nothing;

  select * into result from public.profiles where id = p_uid;
  return result;
end $$;
revoke all on function public.create_profile_for(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.create_profile_for(new.id, new.email, new.raw_user_meta_data);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Safety net for users created before this schema existed.
create or replace function public.ensure_profile()
returns public.profiles language plpgsql security definer set search_path = public, auth as $$
declare u auth.users;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into u from auth.users where id = auth.uid();
  return public.create_profile_for(u.id, u.email, u.raw_user_meta_data);
end $$;
revoke execute on function public.ensure_profile() from public, anon;

-- ---------- app functions ------------------------------------------

create or replace function public.username_available(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_name ~ '^[a-z0-9_.]{3,30}$'
     and not public.is_reserved_username(p_name)
     and not exists (select 1 from public.profiles where username = p_name and id is distinct from auth.uid());
$$;

create or replace function public.reorder_links(p_ids uuid[])
returns void language plpgsql security invoker as $$
begin
  update public.links l set position = t.ord - 1
  from unnest(p_ids) with ordinality as t(id, ord)
  where l.id = t.id and l.user_id = auth.uid();
end $$;
revoke execute on function public.reorder_links(uuid[]) from public, anon;

-- Analytics: public visitors can only record a view/click; they can never read events.
create or replace function public.track_view(p_profile uuid, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = p_profile) then
    insert into public.events (profile_id, type, referrer) values (p_profile, 'view', left(p_ref, 120));
    update public.profiles set views = views + 1 where id = p_profile;
  end if;
end $$;

create or replace function public.track_click(p_link uuid, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  update public.links set clicks = clicks + 1 where id = p_link and active returning user_id into v_user;
  if v_user is not null then
    insert into public.events (profile_id, link_id, type, referrer) values (v_user, p_link, 'click', left(p_ref, 120));
  end if;
end $$;

-- Dashboard analytics in one round-trip (runs as the caller, so RLS applies).
create or replace function public.get_stats(p_days int default 30)
returns jsonb language sql stable as $$
  with params as (select greatest(1, least(coalesce(p_days, 30), 365)) as n),
  days as (
    select d::date as day
    from params, generate_series(current_date - (params.n - 1), current_date, interval '1 day') d
  ),
  ev as (
    select e.created_at::date as day, e.type, e.link_id, e.referrer
    from public.events e, params
    where e.profile_id = auth.uid() and e.created_at >= (current_date - (params.n - 1))
  )
  select jsonb_build_object(
    'daily', (select coalesce(jsonb_agg(jsonb_build_object(
        'day', days.day,
        'views',  (select count(*) from ev where ev.day = days.day and ev.type = 'view'),
        'clicks', (select count(*) from ev where ev.day = days.day and ev.type = 'click')
      ) order by days.day), '[]'::jsonb) from days),
    'links', (select coalesce(jsonb_agg(x order by x.clicks desc, x.title), '[]'::jsonb) from (
        select l.id, l.title, l.type, count(ev.link_id) as clicks
        from public.links l
        left join ev on ev.link_id = l.id and ev.type = 'click'
        where l.user_id = auth.uid() and l.type <> 'header'
        group by l.id, l.title, l.type) x),
    'referrers', (select coalesce(jsonb_agg(r order by r.n desc), '[]'::jsonb) from (
        select coalesce(nullif(ev.referrer, ''), 'Direct') as ref, count(*) as n
        from ev where ev.type = 'view' group by 1 order by 2 desc limit 8) r)
  );
$$;
revoke execute on function public.get_stats(int) from public, anon;

-- "Delete my account" button in Settings.
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();  -- cascades to profile, links, events
end $$;
revoke execute on function public.delete_account() from public, anon;

-- Signed-in users must be granted these explicitly: the revokes above also removed the default PUBLIC access.
grant execute on function public.ensure_profile()      to authenticated;
grant execute on function public.reorder_links(uuid[]) to authenticated;
grant execute on function public.get_stats(int)        to authenticated;
grant execute on function public.delete_account()      to authenticated;

-- ---------- image uploads (avatars, thumbnails, backgrounds) --------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880,
      allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif'];

-- Files live under "<user id>/..." and only that user can write there.
drop policy if exists "media owner insert" on storage.objects;
drop policy if exists "media owner update" on storage.objects;
drop policy if exists "media owner delete" on storage.objects;
drop policy if exists "media owner select" on storage.objects;
create policy "media owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media owner update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media owner select" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
