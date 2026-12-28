/* Optional Supabase browser client bootstrap.
   The current demo remains available until authentication and data adapters
   are integrated and tested. This file never contains privileged credentials. */
(function () {
  window.Hub = window.Hub || {};
  const config = window.BOGGOC_SUPABASE_CONFIG || {};
  const valid = typeof config.url === "string" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url) &&
    typeof config.anonKey === "string" && config.anonKey.trim().length > 20;

  Hub.supabaseReady = false;
  Hub.supabase = null;

  if (!valid) {
    console.info("BOGCOC Hub: Supabase is not configured; secure sign-in is unavailable.");
    return;
  }
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("BOGCOC Hub: Supabase SDK could not be loaded.");
    return;
  }

  Hub.supabase = window.supabase.createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
  Hub.supabaseReady = true;
})();
