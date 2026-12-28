/* Authenticated desktop sidebar, mobile bottom navigation and signed-in account controls. */
(function () {
  const { h, icon, select } = Hub.ui;
  const PAGES = [
    ["dashboard", "Dashboard"], ["services", "Service Operations"], ["roster", "Duty Roster"], ["team", "Team"],
    ["equipment", "Equipment"], ["faults", "Maintenance & Faults"], ["attendance", "Attendance"], ["reports", "Reports"],
    ["training", "Training"], ["announcements", "Announcements"], ["settings", "Settings"]
  ];
  const SHORT = { dashboard: "Home", services: "Services", roster: "Roster", faults: "Faults", reports: "Reports" };

  const items = (current) => PAGES.filter(([key]) => Hub.auth.canSee(key)).map(([key, label]) =>
    h("a", { href: "#/" + key, "aria-current": key === current ? "page" : null }, icon(key), label));

  function bottomBar(current, drawer) {
    const primary = ["dashboard", "services", "roster", "faults", "reports"].filter((k) => Hub.auth.canSee(k)).slice(0, 4);
    const more = h("button", { type: "button", "aria-expanded": "false", "aria-controls": "drawer", "aria-current": primary.includes(current) ? null : "page" }, icon("more"), "More");
    more.addEventListener("click", () => more.setAttribute("aria-expanded", String(drawer.classList.toggle("open"))));
    return h("nav", { class: "bottom-nav", "aria-label": "Main" },
      primary.map((k) => h("a", { href: "#/" + k, "aria-current": k === current ? "page" : null }, icon(k), SHORT[k])), more);
  }

  function accountBar() {
    const user = Hub.auth.user;
    return h("details", { class: "account-menu" },
      h("summary", null, icon("team"), h("span", null, user ? user.fullName : "Account"), h("span", { class: "account-role" }, Hub.auth.ROLES[Hub.auth.role].label)),
      h("div", { class: "account-menu-panel" },
        h("div", { class: "account-menu-identity" }, user && user.avatarUrl ? h("img", { class: "account-avatar", src: user.avatarUrl, alt: "" }) : h("span", { class: "account-avatar account-avatar-fallback", "aria-hidden": "true" }, user ? (user.displayName || "U").slice(0,1).toUpperCase() : "U"),
          h("div", null, h("p", { class: "account-menu-name" }, user ? user.fullName : "Signed in"), h("p", { class: "muted small" }, "Secure BOGGOC workspace"))),
        h("button", { type: "button", class: "btn small", onclick: () => Hub.app.go("#/profile") }, "My Profile"),
        h("button", { type: "button", class: "btn small theme-toggle", onclick: () => {
          Hub.theme.toggle();
          Hub.app.refresh();
        } }, icon(Hub.theme.current === "dark" ? "sun" : "moon"), Hub.theme.current === "dark" ? "Switch to light mode" : "Switch to dark mode"),
        h("button", { type: "button", class: "btn small danger", onclick: async () => {
          try { await Hub.session.signOut(); } catch (error) { console.error(error); Hub.ui.toast(error.message || "Sign out failed", "bad"); }
        } }, "Sign out")));
  }

  Hub.navigation = {
    build(current, content) {
      const settings = Hub.store.settings;
      const drawer = h("nav", { class: "drawer nav", id: "drawer", "aria-label": "All sections" }, items(current), accountBar());
      const mobileTheme = h("button", { type: "button", class: "btn small mobile-theme-button", onclick: () => {
        const next = Hub.theme.toggle();
        mobileTheme.textContent = next === "dark" ? "Light mode" : "Dark mode";
      } }, Hub.theme.current === "dark" ? "Light mode" : "Dark mode");
      const mobileTools = h("header", { class: "mobile-tools", "aria-label": "Account shortcuts" },
        h("span", { class: "mobile-tools-name" }, Hub.auth.user ? Hub.auth.user.fullName : "BOGCOC Hub"),
        h("button", { type: "button", class: "btn small", onclick: () => Hub.app.go("#/profile") }, "My Profile"),
        mobileTheme);
      return h("div", { class: "shell" },
        h("aside", { class: "sidebar" },
          h("div", { class: "brand" }, h("img", { src: "assets/images/logo-placeholder.svg", alt: "Logo placeholder" }),
            h("div", null, h("strong", null, "BOGGOC Hub"), h("span", null, settings.shortName))),
          h("nav", { class: "nav", "aria-label": "Main" }, items(current)), accountBar()),
        mobileTools,
        content,
        drawer, bottomBar(current, drawer));
    }
  };
})();
