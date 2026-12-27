// supabase-config.js
// Safe to commit to GitHub: only uses the public URL + Publishable key.
// Database security is enforced by PostgreSQL Row Level Security (RLS).

const SUPABASE_URL = "https://kytobtmqunqtlmgoyikv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_drhhPWEV5OGk7_UIgaJIlw_iXA6zc7i";

window.supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);