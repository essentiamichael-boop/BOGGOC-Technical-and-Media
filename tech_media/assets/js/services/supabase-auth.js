/* Real Supabase Auth/session service.
   Roles and account activation are always read from the protected profile row. */
(function () {
  const hub = window.Hub = window.Hub || {};
  let current = null;
  let profile = null;
  let listener = null;
  let started = false;
  let signupInProgress = false;
  let suppressAuthEvent = false;

  function client() {
    if (!hub.supabaseReady || !hub.supabase) {
      throw new Error("Secure sign-in is not configured. Please try again later.");
    }
    return hub.supabase;
  }

  async function loadProfile(userId) {
    const { data, error } = await client()
      .from("profiles")
      .select("id, full_name, role, is_active, avatar_url")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("This account is not set up for BOGGOC Hub. Contact the Department Head.");
    if (!data.is_active) throw new Error("Your application is awaiting Department Head approval. You cannot sign in yet.");
    return Object.freeze({
      id: data.id,
      fullName: data.full_name,
      avatarUrl: data.avatar_url || "",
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
      suppressAuthEvent = true;
      try { await client().auth.signOut(); }
      finally { suppressAuthEvent = false; }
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
        if (signupInProgress || suppressAuthEvent) return;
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
    async signUp(fullName, email, password) {
      const cleanName = String(fullName || "").trim().replace(/\s+/g, " ");
      const cleanEmail = String(email || "").trim().toLowerCase();
      if (cleanName.length < 2) throw new Error("Enter your full name.");
      if (!cleanEmail) throw new Error("Enter your email address.");
      if (String(password || "").length < 8) throw new Error("Use a password with at least 8 characters.");
      signupInProgress = true;
      try {
        const { data, error } = await client().auth.signUp({
          email: cleanEmail,
          password: String(password),
          options: { data: { full_name: cleanName } }
        });
        if (error) throw new Error(error.message || "Registration could not be completed. Please try again.");
        // If email confirmation is disabled, Supabase may return a session.
        // New profiles are inactive at the database trigger, so end that session
        // before the user can reach any protected screen.
        if (data.session) {
          const { error: signOutError } = await client().auth.signOut();
          if (signOutError) throw new Error("Your application was created, but sign-out did not complete. Please reload before signing in.");
        }
        current = null;
        profile = null;
        return { emailConfirmationRequired: !data.session, userCreated: !!data.user };
      } finally {
        signupInProgress = false;
      }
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
