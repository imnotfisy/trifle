// Trifle configuration.
//
// Leave SUPABASE_URL / SUPABASE_ANON_KEY empty to run in DEMO MODE: everything works,
// but data lives only in this browser (localStorage) and "Sign in" uses a fake demo account.
//
// To go live, follow SETUP.md, then paste your project's values here.
// (The anon key is designed to be public — security comes from the Row Level Security
// policies in supabase/schema.sql, never from hiding this key. Never paste a service_role key.)
export const CONFIG = {
  SUPABASE_URL: 'https://porhgbngcawegviaxaao.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_2iXKJnpE8E1zytdQBIvcTg_iumz_ydm',

  // Where profile links should point. Leave '' to use wherever the site is hosted.
  // Example once you have a host: 'https://trifle.pages.dev/'
  PUBLIC_URL: '',
};
