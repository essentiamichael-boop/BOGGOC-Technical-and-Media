/* Sidebar (desktop), bottom bar + More menu (phone) and the top bar with the DEMO ROLE switcher. */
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
    return h("div", { class: "role" },
      h("span", { class: "demo-note" }, "Secure BOGGOC workspace"),
      h("span", { class: "account-name" }, user ? user.fullName : "Signed in"),
      h("button", { type: "button", class: "btn small", onclick: async () => {
        try { await Hub.session.signOut(); } catch (error) { console.error(error); Hub.ui.toast(error.message || "Sign out failed", "bad"); }
      } }, "Sign out"));
  }

  Hub.navigation = {
    build(current, content) {
      const settings = Hub.store.settings;
      const drawer = h("nav", { class: "drawer nav", id: "drawer", "aria-label": "All sections" }, items(current));
      return h("div", { class: "shell" },
        h("aside", { class: "sidebar" },
          h("div", { class: "brand" }, h("img", { src: "assets/images/logo-placeholder.svg", alt: "Logo placeholder" }),
            h("div", null, h("strong", null, "BOGGOC Hub"), h("span", null, settings.shortName))),
          h("nav", { class: "nav", "aria-label": "Main" }, items(current))),
        h("div", null,
          h("header", { class: "topbar" },
            accountBar()),
          content),
        drawer, bottomBar(current, drawer));
    }
  };
})();
