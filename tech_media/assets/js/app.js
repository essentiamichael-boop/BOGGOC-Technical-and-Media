/* Secure application start-up and routing. No demo-data fallback is allowed. */
(function () {
  const { h, button, empty, closeModal } = Hub.ui;
  const root = document.getElementById("app");
  const THEME_KEY = "boggoc-hub-theme";
  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
    const colour = document.querySelector('meta[name="theme-color"]');
    if (colour) colour.setAttribute("content", next === "dark" ? "#101a16" : "#15372a");
    return next;
  }
  Hub.theme = {
    get current() { return document.documentElement.dataset.theme || "light"; },
    toggle() { return applyTheme(this.current === "dark" ? "light" : "dark"); },
    set: applyTheme
  };
  applyTheme(Hub.theme.current);
  let lastHash = null;
  let loading = false;
  let ready = false;
  let bootPromise = null;
  let splashComplete = false;
  const splashDelay = new Promise(resolve => setTimeout(() => { splashComplete = true; resolve(); }, 3500));

  function route() {
    const [page = "dashboard", ...params] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    return { page, params };
  }

  function login(errorMessage, infoMessage, initialMode) {
    if (!splashComplete) { splashDelay.then(() => login(errorMessage, infoMessage, initialMode)); return; }
    let mode = initialMode || "signin";
    const card = h("section", { class: "panel login-panel" });
    const themeSwitch = button(Hub.theme.current === "dark" ? "Switch to light mode" : "Switch to dark mode", () => {
      const next = Hub.theme.toggle();
      themeSwitch.textContent = next === "dark" ? "Switch to light mode" : "Switch to dark mode";
    }, { kind: "small theme-login-toggle" });
    const email = h("input", { type: "email", name: "email", autocomplete: "email", required: true, placeholder: "name@example.com" });
    const password = h("input", { type: "password", name: "password", autocomplete: mode === "signup" ? "new-password" : "current-password", required: true, placeholder: "At least 8 characters" });
    const name = h("input", { type: "text", name: "full_name", autocomplete: "name", maxlength: "100", required: true, placeholder: "Your full name" });
    const confirmPassword = h("input", { type: "password", name: "confirm_password", autocomplete: "new-password", required: true, placeholder: "Re-enter your password" });
    const feedback = h("p", { class: "error", role: "alert" }, errorMessage || "");
    const info = h("p", { class: "notice info", role: "status" }, infoMessage || "");
    info.hidden = !infoMessage;
    const submit = h("button", { type: "submit", class: "btn primary" }, "Sign in");
    const switcher = h("button", { type: "button", class: "btn login-switch" }, "Create an account");
    const form = h("form", { class: "login-form", onsubmit: async (event) => {
      event.preventDefault();
      if (loading) return;
      loading = true; submit.disabled = true; switcher.disabled = true;
      submit.textContent = mode === "signup" ? "Submitting…" : "Signing in…";
      feedback.textContent = ""; info.textContent = "";
      try {
        if (mode === "signup") {
          if (password.value !== confirmPassword.value) throw new Error("The passwords do not match.");
          await Hub.session.signUp(name.value, email.value, password.value);
          login("", "Your registration has been submitted. Check your email if confirmation is requested. Your account will remain inactive until the Department Head approves it. You can sign in after approval.", "signin");
          return;
        }
        await Hub.session.signIn(email.value, password.value);
        await startAuthenticated();
      } catch (error) {
        feedback.textContent = error.message || (mode === "signup" ? "Registration failed. Please try again." : "Sign-in failed. Please try again.");
      } finally {
        loading = false;
        if (document.body.contains(submit)) {
          submit.disabled = false; switcher.disabled = false;
          submit.textContent = mode === "signup" ? "Submit registration" : "Sign in";
        }
      }
    } });
    const nameLabel = h("label", null, "Full name", name);
    const confirmLabel = h("label", null, "Confirm password", confirmPassword);
    function setMode(nextMode) {
      mode = nextMode;
      const signingUp = mode === "signup";
      card.querySelector(".login-title").textContent = signingUp ? "Create your account" : "Sign in";
      card.querySelector(".login-description").textContent = signingUp
        ? "Submit your details for Department Head approval. New accounts are created as inactive workers; you cannot choose your role."
        : "Use your approved BOGGOC Hub account. New staff can register below.";
      if (signingUp) form.insertBefore(nameLabel, form.firstChild);
      else nameLabel.remove();
      if (signingUp) form.insertBefore(confirmLabel, submit);
      else confirmLabel.remove();
      password.autocomplete = signingUp ? "new-password" : "current-password";
      submit.textContent = signingUp ? "Submit registration" : "Sign in";
      switcher.textContent = signingUp ? "Already have an account? Sign in" : "Create an account";
      feedback.textContent = "";
      info.textContent = "";
      info.hidden = true;
    }
    switcher.addEventListener("click", () => setMode(mode === "signup" ? "signin" : "signup"));
    form.append(h("label", null, "Email address", email), h("label", null, "Password", password), feedback, info, submit);
    card.append(
      h("div", { class: "brand" }, h("img", { src: "assets/images/logo-placeholder.svg", alt: "BOGCOC logo" }),
        h("div", null, h("strong", null, "BOGCOC Hub"), h("span", null, "Technical, Media & Electrical Services"))),
      themeSwitch,
      h("h1", { class: "login-title" }, "Sign in"),
      h("p", { class: "muted login-description" }, "Use your approved BOGGOC Hub account. New staff can register below."),
      form, switcher
    );
    root.replaceChildren(h("main", { class: "login-shell", id: "main" }, card));
    if (initialMode === "signup") setMode("signup");
  }

  function render() {
    if (!ready || !Hub.session.authenticated) return login();
    const { page, params } = route();
    const same = lastHash === location.hash;
    const scroll = window.scrollY;
    const focusedId = same && document.activeElement ? document.activeElement.id : "";
    lastHash = location.hash;
    let body;
    const screen = Hub.screens[page];
    try {
      if (!screen) body = empty("That page does not exist.", Hub.ui.link("Go to the dashboard", "#/dashboard", "primary"));
      else if (!Hub.auth.canSee(page)) body = empty("This section is not available to your account.", Hub.ui.link("Go to the dashboard", "#/dashboard", "primary"));
      else body = screen(params);
    } catch (error) {
      console.error(error);
      body = empty("This screen could not be shown. Reload the page to try again.", button("Reload", () => location.reload()));
    }
    const main = h("main", { id: "main", tabindex: "-1", class: same ? null : "enter" }, body);
    const updateView = () => {
      root.replaceChildren(Hub.navigation.build(page, main));
      if (same) {
        window.scrollTo(0, scroll);
        const again = focusedId && document.getElementById(focusedId);
        if (again) again.focus({ preventScroll: true });
      } else window.scrollTo(0, 0);
    };
    // Use the browser's lightweight shared-element transition when supported.
    // Older browsers and reduced-motion users get the immediate, accessible update.
    if (!same && typeof document.startViewTransition === "function" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      try { document.startViewTransition(updateView); }
      catch (_) { updateView(); }
    } else updateView();
  }

  async function startAuthenticated() {
    if (!splashComplete) { await splashDelay; }
    if (!Hub.session.authenticated) { ready = false; login(); return; }
    if (ready) { render(); return; }
    if (bootPromise) return bootPromise;
    bootPromise = (async () => {
      try {
        await Hub.store.init();
        ready = true;
        render();
      } catch (error) {
        console.error(error);
        ready = false;
        root.replaceChildren(empty(error.message || "The secure data connection could not be loaded.", button("Retry", () => startAuthenticated(), { kind: "primary" })));
      } finally {
        bootPromise = null;
      }
    })();
    return bootPromise;
  }

  Hub.app = {
    refresh: render,
    go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  };

  document.getElementById("skip-link").addEventListener("click", (e) => { e.preventDefault(); const m = document.getElementById("main"); if (m) m.focus(); });
  window.addEventListener("hashchange", () => { closeModal(); render(); });
  Hub.session.onChange((profile, error) => {
    if (!profile) {
      ready = false;
      if (Hub.store && Hub.store.clearRemote) Hub.store.clearRemote();
      login(error && error.message ? error.message : "");
    } else startAuthenticated();
  });

  Hub.session.init().then(async profile => {
    await splashDelay;
    if (profile) return startAuthenticated();
    ready = false;
    login();
  }).catch(error => {
    console.error(error);
    ready = false;
    login(error.message || "Secure sign-in is temporarily unavailable.");
  });
})();
