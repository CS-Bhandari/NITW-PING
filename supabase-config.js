// supabase-config.js
// Safe to commit to GitHub: only uses the public URL + Publishable key.
// Database security is enforced by PostgreSQL Row Level Security (RLS).


// supabase-config.js
const SUPABASE_URL = "https://kytobtmqunqtlmgoyikv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_drhhPWEV5OGk7_UIgaJIlw_iXA6zc7i";

if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("Supabase SDK failed to load from CDN. Check network or CDN URL.");
    window.supabaseClient = null;
} else {
    window.supabaseClient = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY
    );
}