/* Real Supabase Auth/session service.
   This module does not replace the demo auth layer until the production UI/data
   adapter is ready. It never trusts role data from browser storage or metadata. */
(function () {
  const hub = window.Hub = window.Hub || {};
  let current = null;
  let profile = null;
  let listener = null;
  let started = false;

  function client() {
    if (!hub.supabaseReady || !hub.supabase) {
      throw new Error("Secure sign-in is not configured. Please try again later.");
    }
    return hub.supabase;
  }

  async function loadProfile(userId) {
    const { data, error } = await client()
      .from("profiles")
      .select("id, full_name, role, is_active")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("This account is not set up for BOGGOC Hub. Contact the Department Head.");
    if (!data.is_active) throw new Error("This account is inactive. Contact the Department Head.");
    return Object.freeze({
      id: data.id,
      fullName: data.full_name,
      role: data.role,
      active: data.is_active
    });
  }

  async function resolveSession(session) {
    current = session || null;
    profile = null;
    if (!session || !session.user) return null;
    try {
      profile = await loadProfile(session.user.id);
      return profile;
    } catch (error) {
      // Do not leave a valid Supabase session running for an inactive/unprovisioned profile.
      await client().auth.signOut();
      current = null;
      profile = null;
      throw error;
    }
  }

  hub.session = {
    async init() {
      if (started) return profile;
      started = true;
      const sb = client();
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      const resolved = await resolveSession(data.session);
      const subscription = sb.auth.onAuthStateChange((_event, session) => {
        // Supabase recommends keeping this callback synchronous; defer profile I/O.
        Promise.resolve().then(() => resolveSession(session)).then((p) => {
          if (listener) listener(p);
        }).catch((e) => {
          console.warn("BOGCOC Hub session profile could not be loaded.", e);
          if (listener) listener(null, e);
        });
      });
      this.subscription = subscription.data.subscription;
      return resolved;
    },
    async signIn(email, password) {
      const cleanEmail = String(email || "").trim().toLowerCase();
      if (!cleanEmail || !String(password || "")) {
        throw new Error("Enter your email address and password.");
      }
      const { data, error } = await client().auth.signInWithPassword({
        email: cleanEmail,
        password: String(password)
      });
      if (error) throw new Error("Sign-in failed. Check your details and try again.");
      return resolveSession(data.session);
    },
    async signOut() {
      const { error } = await client().auth.signOut();
      if (error) throw error;
      current = null;
      profile = null;
      if (listener) listener(null);
    },
    onChange(callback) { listener = callback; },
    get user() { return current && current.user ? current.user : null; },
    get profile() { return profile; },
    get authenticated() { return !!(current && current.user && profile); }
  };
})();
