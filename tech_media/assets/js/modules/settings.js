/* Department profile, functional areas, lists, checklist templates and demo reset. */
(function () {
  const { h, badge, button, names, options, panel, pageHead, list, form, confirm, toast, notice } = Hub.ui;

  const profile = () => {
    const s = Hub.store.settings;
    form("Department profile", [
      { name: "displayName", label: "Display name", value: s.displayName, required: true, wide: true },
      { name: "shortName", label: "Short name", value: s.shortName, required: true },
      { name: "oversight", label: "Contact / oversight label", value: s.oversight }
    ], (v) => { Hub.store.saveSettings(v); toast("Profile saved"); });
  };

  const area = (a) => form(a ? "Edit functional area" : "Add functional area", [
    { name: "name", label: "Name", value: a && a.name, required: true, wide: true },
    { name: "description", label: "Description", type: "textarea", value: a && a.description },
    { name: "active", label: "Enabled", type: "checkbox", value: a ? a.active : true }
  ], (v) => {
    if (Hub.store.all("functionalAreas").some((x) => (!a || x.id !== a.id) && x.name.toLowerCase() === v.name.toLowerCase())) return { name: "Another area already has this name." };
    if (a) Hub.store.update("functionalAreas", a.id, v); else Hub.store.insert("functionalAreas", "area", v);
    toast("Functional area saved");
  });

  const editList = (key, title) => form(title, [
    { name: "text", label: "One per line", type: "textarea", value: Hub.store.settings[key].join("\n"), required: true }
  ], (v) => {
    const values = [...new Set(v.text.split("\n").map((x) => x.trim()).filter(Boolean))];
    if (!values.length) return { text: "Enter at least one." };
    Hub.store.saveSettings({ [key]: values });
    toast("List saved");
  });

  function templateItem(t, phase, item) {
    const i = item || { priority: "Normal", required: true, offsetMin: phase === "before" ? -30 : phase === "during" ? 30 : 180 };
    form(item ? "Edit template check" : "Add template check", [
      { name: "title", label: "Title", value: i.title, required: true, wide: true },
      { name: "functionalAreaId", label: "Functional area", type: "select", options: options.areas(), value: i.functionalAreaId, required: true },
      { name: "priority", label: "Priority", type: "select", options: options.list(Hub.checklists.PRIORITIES), value: i.priority },
      { name: "offsetMin", label: "Due, in minutes from start (negative is before)", type: "number", min: -720, value: i.offsetMin, required: true },
      { name: "required", label: "Required check", type: "checkbox", value: i.required }
    ], (v) => {
      v.offsetMin = Number(v.offsetMin);
      const items = item ? t.phases[phase].map((x) => (x.id === item.id ? Object.assign({}, x, v) : x))
        : t.phases[phase].concat(Object.assign({ id: "tpl_item_" + Date.now(), description: "" }, v));
      Hub.store.update("checklistTemplates", t.id, { phases: Object.assign({}, t.phases, { [phase]: items }) });
      toast("Template saved");
    });
  }

  const newTemplate = () => form("New checklist template", [
    { name: "name", label: "Name", required: true },
    { name: "serviceType", label: "Service type", type: "select", options: options.list(Hub.store.settings.serviceTypes) }
  ], (v) => { Hub.store.insert("checklistTemplates", "tpl", Object.assign({ phases: { before: [], during: [], after: [] }, active: true }, v)); toast("Template created"); });

  Hub.screens.settings = function () {
    const s = Hub.store.settings;
    return [
      pageHead("Settings", "Adapt the app to the real department after assessment.", []),
      notice("Sign-in and row-level permissions will be built in Supabase later. The DEMO ROLE switcher is not security. Changes are stored in this browser only and do not reach other people or devices.", "info", "settings"),
      panel("Department profile", Hub.ui.facts([["Display name", s.displayName], ["Short name", s.shortName], ["Contact / oversight", s.oversight], ["Logo", "Placeholder: replace assets/images/logo-placeholder.svg"]]), button("Edit profile", profile, { kind: "small primary" })),
      panel("Functional areas", [h("p", { class: "muted small" }, "These are working groups, not new official church offices. Leadership and church authority must confirm the real structure."),
        list(Hub.store.all("functionalAreas").map((a) => [h("div", { class: "main" }, h("strong", null, a.name), h("div", { class: "meta" }, a.description)),
          h("div", { class: "actions" }, badge(a.active ? "Active" : "Disabled"), button("Edit", () => area(a), { kind: "small" }))]), "No areas yet.")], button("Add area", () => area(), { kind: "small primary" })),
      h("div", { class: "grid2" },
        panel("Service types", h("p", null, s.serviceTypes.join(", ")), button("Edit list", () => editList("serviceTypes", "Service types"), { kind: "small" })),
        panel("Equipment categories", h("p", null, s.categories.join(", ")), button("Edit list", () => editList("categories", "Equipment categories"), { kind: "small" }))),
      panel("Competence labels", [h("p", null, s.levels.join(", ")), h("p", { class: "muted small" }, "List the starting level first. Backup cover counts anyone above it. Nobody is promoted automatically.")],
        button("Edit labels", () => form("Competence labels", s.levels.map((l, i) => ({ name: "l" + i, label: "Level " + (i + 1), value: l, required: true })), (v) => {
          const next = s.levels.map((_, i) => v["l" + i]);
          if (new Set(next).size !== next.length) return { l0: "Each label must be different." };
          Hub.store.all("users").forEach((u) => { const at = s.levels.indexOf(u.level); if (at >= 0) Hub.store.update("users", u.id, { level: next[at] }); });
          Hub.store.saveSettings({ levels: next });
          toast("Labels saved");
        }), { kind: "small" })),
      panel("Checklist templates", Hub.store.all("checklistTemplates").map((t) => h("details", null,
        h("summary", null, `${t.name} (${t.serviceType}) `, badge(t.active ? "Active" : "Disabled")),
        h("p", null, button(t.active ? "Disable template" : "Enable template", () => { Hub.store.update("checklistTemplates", t.id, { active: !t.active }); Hub.app.refresh(); }, { kind: "small" })),
        Object.entries(Hub.checklists.PHASES).map(([phase, label]) => [h("h3", null, label),
          list(t.phases[phase].map((i) => [h("div", { class: "main" }, i.title, h("div", { class: "meta" }, `${names.area(i.functionalAreaId)}, ${i.required ? "required" : "optional"}`)),
            h("div", { class: "actions" }, button("Edit", () => templateItem(t, phase, i), { kind: "small" }),
              button("Remove", () => confirm("Remove template check", `Remove “${i.title}” from the template? Existing services keep it.`, "Remove", () => Hub.store.update("checklistTemplates", t.id, { phases: Object.assign({}, t.phases, { [phase]: t.phases[phase].filter((x) => x.id !== i.id) }) })), { kind: "small danger" }))]), "No checks."),
          button("Add check", () => templateItem(t, phase), { kind: "small" })]))), button("New template", newTemplate, { kind: "small primary" })),
      panel("Demo data", [h("p", null, "Restore the original sample records. Everything you added or changed in this browser is removed."),
        button("Reset demo data", () => confirm("Reset demo data", "All your changes in this browser will be permanently removed and the sample records restored.", "Reset demo data", () => { Hub.store.reset(); toast("Sample data restored"); }), { kind: "danger" })]),
      panel("Notifications (future feature)", [h("p", null, "Email, SMS and push notifications are not connected in this prototype."), button("Set up notifications (not available yet)", null, { disabled: true, title: "Not connected in this prototype" })])
    ];
  };
})();
