/* Secure application start-up and routing. No demo-data fallback is allowed. */
(function () {
  const { h, button, empty, closeModal } = Hub.ui;
  const root = document.getElementById("app");
  let lastHash = null;
  let loading = false;
  let ready = false;
  let bootPromise = null;

  function route() {
    const [page = "dashboard", ...params] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    return { page, params };
  }

  function login(errorMessage) {
    const email = h("input", { type: "email", name: "email", autocomplete: "username", required: true, placeholder: "name@example.com" });
    const password = h("input", { type: "password", name: "password", autocomplete: "current-password", required: true, placeholder: "Password" });
    const feedback = h("p", { class: "error", role: "alert" }, errorMessage || "");
    const submit = h("button", { type: "submit", class: "btn primary" }, "Sign in");
    const form = h("form", { class: "login-form", onsubmit: async (event) => {
      event.preventDefault();
      if (loading) return;
      loading = true; submit.disabled = true; submit.textContent = "Signing in…"; feedback.textContent = "";
      try {
        await Hub.session.signIn(email.value, password.value);
        await startAuthenticated();
      } catch (error) {
        feedback.textContent = error.message || "Sign-in failed. Please try again.";
      } finally {
        loading = false; submit.disabled = false; submit.textContent = "Sign in";
      }
    } },
      h("label", null, "Email address", email),
      h("label", null, "Password", password),
      feedback, submit);
    root.replaceChildren(h("main", { class: "login-shell", id: "main" },
      h("section", { class: "panel login-panel" },
        h("div", { class: "brand" }, h("img", { src: "assets/images/logo-placeholder.svg", alt: "BOGGOC logo" }),
          h("div", null, h("strong", null, "BOGGOC Hub"), h("span", null, "Technical, Media & Electrical Services"))),
        h("h1", null, "Sign in"),
        h("p", { class: "muted" }, "Use the account provided by your Department Head. Only active, approved accounts can access the hub."),
        form)));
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
    const main = h("main", { id: "main", tabindex: "-1" }, body);
    root.replaceChildren(Hub.navigation.build(page, main));
    if (same) {
      window.scrollTo(0, scroll);
      const again = focusedId && document.getElementById(focusedId);
      if (again) again.focus({ preventScroll: true });
    } else window.scrollTo(0, 0);
  }

  async function startAuthenticated() {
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

  Hub.session.init().then(profile => {
    if (profile) return startAuthenticated();
    ready = false;
    login();
  }).catch(error => {
    console.error(error);
    ready = false;
    login(error.message || "Secure sign-in is temporarily unavailable.");
  });
})();