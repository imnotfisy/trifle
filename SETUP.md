# Trifle setup

Trifle is a static site (no build step) plus a Supabase project for accounts, data and uploads.
Until you configure Supabase it runs in **demo mode** (data stays in your browser), so you can try it right now:

```powershell
node trifle/dev-server.mjs 5173
```

Open http://localhost:5173.

## Going live: 4 steps (about 10 minutes)

### 1. Create the Supabase project
1. Sign up at https://supabase.com (free) and click **New project**. Pick any name and a strong database password, and the region closest to your users.
2. When it's ready, open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and click **Run**.
   This creates the tables, security policies, analytics functions and the `media` storage bucket.

### 2. Turn on Google login
1. In Google Cloud Console (https://console.cloud.google.com): create a project → **APIs & Services → OAuth consent screen** (External, fill in the app name "Trifle" and your email) → **Credentials → Create credentials → OAuth client ID → Web application**.
2. Under **Authorized redirect URIs** add the callback URL Supabase shows you at **Authentication → Providers → Google** (it looks like `https://<project-ref>.supabase.co/auth/v1/callback`).
3. Copy the **Client ID** and **Client secret** into that same Supabase Google provider screen, enable it, and save.

### 3. Tell Supabase where the site lives
**Authentication → URL Configuration**
- **Site URL**: your live address, e.g. `https://yourname.github.io/trifle/`
- **Redirect URLs**: add that same address, plus `http://localhost:5173/` for local testing.

### 4. Connect the site
Open **Project Settings → API** and copy:
- **Project URL**
- **anon public** key (NOT the `service_role` key — that one must never go in a website)

Paste them into `js/config.js`. Reload: the "demo mode" banner disappears and Google login is live.

## Hosting for free
Upload the contents of the `trifle/` folder to any static host: GitHub Pages, Cloudflare Pages or Netlify.
Profile links look like `https://your-site/#/@username`.

## Security notes
- The anon key in `config.js` is public by design. What protects data is Row Level Security in `schema.sql`: users can only change their own profile, links and files; visitors can only read public pages and record a view/click.
- Link URLs are limited to `http(s):`, `mailto:` and `tel:` both in the app and in the database.
- Analytics events can't be read by anyone except the page owner.
- Supabase's free tier pauses projects after about a week of no activity. Visiting the dashboard wakes it back up.
