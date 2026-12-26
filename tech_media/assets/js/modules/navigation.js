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

  function roleSwitcher() {
    const auth = Hub.auth;
    const roleSelect = select(Object.entries(auth.ROLES).map(([k, r]) => [k, r.label]), auth.role, { "aria-label": "Demo role", id: "demo-role" });
    roleSelect.addEventListener("change", () => { auth.setRole(roleSelect.value); Hub.app.refresh(); });
    const people = auth.role === "viewer" ? [] : auth.peopleFor(auth.role);
    let person = null;
    if (people.length > 1) {
      person = select(people.map((p) => [p.id, p.fullName]), auth.userId, { "aria-label": "Preview as this demo person", id: "demo-person" });
      person.addEventListener("change", () => { auth.setUser(person.value); Hub.app.refresh(); });
    }
    return h("div", { class: "role" }, h("b", null, "DEMO ROLE"), roleSelect, person);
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
            h("span", { class: "demo-note" }, "Demo data, saved in this browser only. Roles are a preview, not security."),
            roleSwitcher()),
          content),
        drawer, bottomBar(current, drawer));
    }
  };
})();
