/* Department settings and functional areas backed by Supabase. */
(function () {
  const { h, badge, button, names, options, panel, pageHead, list, form, confirm, toast, empty } = Hub.ui;

  Hub.forms.functionalArea = function (area) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can manage functional areas", "bad");
    const a = area || {};
    form(area ? "Edit functional area" : "Add functional area", [
      { name: "name", label: "Area name", value: a.name, required: true },
      { name: "description", label: "Description", type: "textarea", value: a.description }
    ], async v => {
      const duplicate = Hub.store.all("functionalAreas").some(x => x.id !== a.id && x.name.toLowerCase() === v.name.trim().toLowerCase());
      if (duplicate) return { name: "A functional area with this name already exists." };
      const payload = { name: v.name.trim(), description: v.description || null };
      if (area) {
        const remote = await Hub.repository.update("functional_areas", area.id, payload);
        Hub.store.applyRemote("update", "functionalAreas", Object.assign({}, area, payload, { active: remote.is_active }));
      } else {
        const remote = await Hub.repository.insert("functional_areas", Object.assign({}, payload, { is_active: true }));
        Hub.store.applyRemote("insert", "functionalAreas", { id: remote.id, name: remote.name, description: remote.description || "", active: true });
      }
      toast("Functional area saved");
    }, "Save area");
  };

  function departmentSettings() {
    const s = Hub.store.settings;
    form("Department settings", [
      { name: "displayName", label: "Department name", value: s.displayName, required: true },
      { name: "timezone", label: "Time zone", type: "select", options: [["Africa/Lagos", "Africa/Lagos (Nigeria)"], ["UTC", "UTC"], ["Europe/London", "Europe/London"]], value: s.timezone || "Africa/Lagos" },
      { name: "announcementsEnabled", label: "Enable announcements", type: "checkbox", value: s.announcementsEnabled !== false },
      { name: "attendanceEnabled", label: "Enable attendance", type: "checkbox", value: s.attendanceEnabled !== false },
      { name: "trainingEnabled", label: "Enable training", type: "checkbox", value: s.trainingEnabled !== false }
    ], async v => {
      const settings = {
        department_name: v.displayName.trim(), timezone: v.timezone,
        announcements_enabled: !!v.announcementsEnabled,
        attendance_enabled: !!v.attendanceEnabled,
        training_enabled: !!v.trainingEnabled
      };
      await Hub.repository.call("update_department_settings", { p_settings: settings });
      Hub.store.applyRemoteSettings({
        displayName: settings.department_name, timezone: settings.timezone,
        announcementsEnabled: settings.announcements_enabled,
        attendanceEnabled: settings.attendance_enabled,
        trainingEnabled: settings.training_enabled
      });
      toast("Department settings saved");
    }, "Save settings");
  }

  Hub.screens.settings = function () {
    if (!Hub.auth.isHead()) return empty("Settings are restricted to the Department Head.");
    const areas = Hub.store.all("functionalAreas").slice().sort((a, b) => a.name.localeCompare(b.name));
    return [
      pageHead("Settings", "Manage department-wide settings and functional areas."),
      panel("Department configuration", [
        h("p", null, "These settings are stored in Supabase and apply to every signed-in user."),
        h("div", { class: "actions" }, button("Edit department settings", departmentSettings, { kind: "primary" }))
      ]),
      panel("Functional areas", [
        h("div", { class: "actions" }, button("Add functional area", () => Hub.forms.functionalArea(), { kind: "primary", icon: "plus" })),
        areas.length ? list(areas.map(area => [
          h("div", { class: "main" }, h("strong", null, area.name), h("div", { class: "meta" }, area.description || "No description")),
          h("div", { class: "actions" }, badge(area.active ? "Active" : "Inactive"),
            button("Edit", () => Hub.forms.functionalArea(area), { kind: "small" }),
            area.active && button("Deactivate", () => confirm("Deactivate functional area", `Deactivate “${area.name}”? Existing records will be retained.`, "Deactivate", async () => {
              await Hub.repository.update("functional_areas", area.id, { is_active: false });
              Hub.store.applyRemote("update", "functionalAreas", Object.assign({}, area, { active: false }));
              toast("Functional area deactivated");
            }), { kind: "small danger" }))
        ])) : empty("No functional areas have been created.")
      ])
    ];
  };
})();