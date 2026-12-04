-- =====================================================================
-- Trifle — friends + realtime sync
-- Run once in Supabase → SQL Editor → New query → Run (safe to re-run).
-- Requires schema.sql to have been run first.
-- =====================================================================

-- ---------- table ---------------------------------------------------

create table if not exists public.friendships (
  id            uuid primary key default gen_random_uuid(),
  requester_id  uuid not null references public.profiles(id) on delete cascade,
  addressee_id  uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  constraint no_self_friend check (requester_id <> addressee_id)
);

-- One row per pair of people, whichever way round the request went.
create unique index if not exists friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_requester on public.friendships (requester_id, status);
create index if not exists friendships_addressee on public.friendships (addressee_id, status);

-- ---------- security ------------------------------------------------
-- People can only READ rows they are part of. All changes go through the
-- functions below, which enforce the rules (no direct insert/update/delete).

alter table public.friendships enable row level security;
drop policy if exists "participants read friendships" on public.friendships;
create policy "participants read friendships" on public.friendships
  for select to authenticated using (auth.uid() in (requester_id, addressee_id));
grant select on public.friendships to authenticated;

-- ---------- actions -------------------------------------------------

-- Send a request. If they already asked you, this accepts it instead.
-- Returns 'pending', 'accepted' or 'friends'.
create or replace function public.request_friend(p_target uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  f  public.friendships;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_target = me then raise exception 'You can''t add yourself.'; end if;
  if not exists (select 1 from public.profiles where id = p_target) then raise exception 'User not found.'; end if;

  select * into f from public.friendships
   where least(requester_id, addressee_id) = least(me, p_target)
     and greatest(requester_id, addressee_id) = greatest(me, p_target);

  if found then
    if f.status = 'accepted' then return 'friends'; end if;
    if f.requester_id = me then return 'pending'; end if;
    update public.friendships set status = 'accepted', responded_at = now() where id = f.id;
    return 'accepted';
  end if;

  if (select count(*) from public.friendships where requester_id = me and status = 'pending') >= 50 then
    raise exception 'Too many pending requests. Wait for some to be answered.';
  end if;

  insert into public.friendships (requester_id, addressee_id) values (me, p_target);
  return 'pending';
end $$;

-- Accept or decline a request that someone sent you.
create or replace function public.respond_friend(p_other uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now()
     where requester_id = p_other and addressee_id = me and status = 'pending';
  else
    delete from public.friendships
     where requester_id = p_other and addressee_id = me and status = 'pending';
  end if;
end $$;

-- Unfriend, cancel a request you sent, or (same thing) clear a pending one.
create or replace function public.remove_friend(p_other uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from public.friendships
   where (requester_id = me and addressee_id = p_other) or (requester_id = p_other and addressee_id = me);
end $$;

revoke execute on function public.request_friend(uuid)          from public, anon;
revoke execute on function public.respond_friend(uuid, boolean) from public, anon;
revoke execute on function public.remove_friend(uuid)           from public, anon;
grant  execute on function public.request_friend(uuid)          to authenticated;
grant  execute on function public.respond_friend(uuid, boolean) to authenticated;
grant  execute on function public.remove_friend(uuid)           to authenticated;

-- ---------- realtime (sync across devices) --------------------------
-- Lets the app hear about changes made on another device or by a friend.
-- Row Level Security still applies: you only receive rows you're allowed to see.

alter table public.friendships replica identity full;
alter table public.links       replica identity full;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['friendships', 'links', 'profiles'] loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null;
      end;
    end loop;
  end if;
end $$;
