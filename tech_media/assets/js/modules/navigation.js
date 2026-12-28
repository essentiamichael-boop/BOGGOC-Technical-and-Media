/* Authenticated desktop sidebar, mobile bottom navigation and signed-in account controls. */
(function () {
  const { h, icon } = Hub.ui;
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
    const more = h("button", { type: "button", "aria-label": "More sections", title: "More sections", "aria-expanded": "false", "aria-controls": "drawer", "aria-current": primary.includes(current) ? null : "page" }, icon("more"));
    more.addEventListener("click", () => more.setAttribute("aria-expanded", String(drawer.classList.toggle("open"))));
    return h("nav", { class: "bottom-nav", "aria-label": "Main" },
      primary.map((k) => h("a", { href: "#/" + k, "aria-label": SHORT[k], title: SHORT[k], "aria-current": k === current ? "page" : null }, icon(k))), more);
  }

  function accountBar() {
    const user = Hub.auth.user;
    return h("details", { class: "account-menu" },
      h("summary", { "aria-label": "Account menu", title: "Account" }, icon("profile"), h("span", null, user ? user.fullName : "Account"), h("span", { class: "account-role" }, Hub.auth.ROLES[Hub.auth.role].label)),
      h("div", { class: "account-menu-panel" },
        h("div", { class: "account-menu-identity" }, user && user.avatarUrl ? h("img", { class: "account-avatar", src: user.avatarUrl, alt: "" }) : h("span", { class: "account-avatar account-avatar-fallback", "aria-hidden": "true" }, user ? (user.displayName || "U").slice(0,1).toUpperCase() : "U"),
          h("div", null, h("p", { class: "account-menu-name" }, user ? user.fullName : "Signed in"), h("p", { class: "muted small" }, "Secure BOGGOC workspace"))),
        h("button", { type: "button", class: "btn small icon-only", "aria-label": "My profile", title: "My profile", onclick: () => Hub.app.go("#/profile") }, icon("profile")),
        h("button", { type: "button", class: "btn small icon-only theme-toggle", "aria-label": Hub.theme.current === "dark" ? "Switch to light mode" : "Switch to dark mode", title: Hub.theme.current === "dark" ? "Light mode" : "Dark mode", onclick: () => {
          Hub.theme.toggle();
          Hub.app.refresh();
        } }, icon(Hub.theme.current === "dark" ? "sun" : "moon")),
        h("button", { type: "button", class: "btn small danger", onclick: async () => {
          try { await Hub.session.signOut(); } catch (error) { console.error(error); Hub.ui.toast(error.message || "Sign out failed", "bad"); }
        } }, "Sign out")));
  }

  Hub.navigation = {
    build(current, content) {
      const settings = Hub.store.settings;
      const drawer = h("nav", { class: "drawer nav", id: "drawer", "aria-label": "All sections" }, items(current), accountBar());
      const mobileTheme = h("button", {
        type: "button", class: "btn small icon-only mobile-theme-button",
        "aria-label": Hub.theme.current === "dark" ? "Switch to light mode" : "Switch to dark mode",
        title: Hub.theme.current === "dark" ? "Light mode" : "Dark mode",
        onclick: () => {
          const next = Hub.theme.toggle();
          mobileTheme.setAttribute("aria-label", next === "dark" ? "Switch to light mode" : "Switch to dark mode");
          mobileTheme.title = next === "dark" ? "Light mode" : "Dark mode";
          mobileTheme.replaceChildren(icon(next === "dark" ? "sun" : "moon"));
        }
      }, icon(Hub.theme.current === "dark" ? "sun" : "moon"));
      const mobileTools = h("header", { class: "mobile-tools", "aria-label": "Account shortcuts" },
        h("span", { class: "mobile-tools-name" }, Hub.auth.user ? Hub.auth.user.fullName : "BOGCOC Hub"),
        h("button", { type: "button", class: "btn small icon-only", "aria-label": "My profile", title: "My profile", onclick: () => Hub.app.go("#/profile") }, icon("profile")),
        mobileTheme);
      return h("div", { class: "shell" },
        h("aside", { class: "sidebar" },
          h("div", { class: "brand" }, h("img", { src: "assets/images/logo-placeholder.svg", alt: "Logo placeholder" }),
            h("div", null, h("strong", null, "BOGCOC Hub"), h("span", null, settings.shortName))),
          h("nav", { class: "nav", "aria-label": "Main" }, items(current)), accountBar()),
        mobileTools,
        content,
        drawer, bottomBar(current, drawer));
    }
  };
})();
