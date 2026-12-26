/* Notice board and technical requirements for special programmes. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, facts, form, confirm, toast, empty } = Hub.ui;
  const CATEGORIES = ["General", "Service Instructions", "Training", "Equipment", "Safety", "Programme Coordination"];
  const REQ_STATUS = ["Received", "Under Review", "Confirmed", "Needs Clarification"];
  const REQ_FIELDS = [["duration", "Duration"], ["expectedAttendance", "Expected attendance"], ["microphones", "Microphones / instruments"], ["projection", "Projection"], ["media", "Videos / slides"], ["lighting", "Lighting"], ["photography", "Photography / video"], ["livestream", "Livestreaming, if available"], ["power", "Power / equipment needs"]];
  const me = () => Hub.auth.userId;
  let tab = "notices";
  let category = "";

  Hub.forms.announcement = function (a) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can post announcements", "bad");
    const n = a || { category: "General" };
    form(a ? "Edit announcement" : "Create announcement", [
      { name: "title", label: "Title", value: n.title, required: true, wide: true },
      { name: "body", label: "Message", type: "textarea", value: n.body, required: true },
      { name: "category", label: "Category", type: "select", options: options.list(CATEGORIES), value: n.category },
      { name: "expiresAt", label: "Expiry date (optional)", type: "date", value: n.expiresAt },
      { name: "pinned", label: "Pin to the top", type: "checkbox", value: n.pinned }
    ], (v) => {
      if (v.expiresAt && !a && v.expiresAt < Hub.store.today()) return { expiresAt: "Choose today or a later date." };
      const saved = a ? Hub.store.update("announcements", a.id, v) : Hub.store.insert("announcements", "ann", Object.assign({ authorId: me(), createdAt: Hub.store.today(), readBy: [] }, v));
      Hub.store.log(me(), "posted", "announcement", saved.id, `${a ? "Edited" : "Posted"} “${saved.title}”`);
      toast("Announcement saved");
    }, "Save announcement");
  };

  function requirementForm(record, programmeId) {
    const r = record || { programmeId: programmeId || "", status: "Received", requirements: {} };
    form(record ? "Edit requirements" : "Add technical requirements", [
      { name: "programmeId", label: "Programme / service", type: "select", options: options.services("Choose a programme"), value: r.programmeId, required: true, wide: true, hint: "The date comes from the programme. Create it in Service Operations first." },
      { name: "requestedBy", label: "Contact person", value: r.requestedBy, required: true },
      { name: "status", label: "Status", type: "select", options: options.list(REQ_STATUS), value: r.status },
      ...REQ_FIELDS.map(([k, l]) => ({ name: k, label: l, value: r.requirements[k] })),
      { name: "notes", label: "Notes", type: "textarea", value: r.notes }
    ], (v) => {
      if (!Hub.store.get("services", v.programmeId)) return { programmeId: "That programme no longer exists." };
      const clash = Hub.store.where("technicalRequirements", (x) => x.programmeId === v.programmeId && (!record || x.id !== record.id));
      if (clash.length) return { programmeId: "This programme already has requirements. Edit that record instead." };
      const requirements = {};
      REQ_FIELDS.forEach(([k]) => { requirements[k] = v[k]; delete v[k]; });
      const data = Object.assign(v, { requirements });
      const saved = record ? Hub.store.update("technicalRequirements", record.id, data) : Hub.store.insert("technicalRequirements", "req", data);
      Hub.store.log(me(), "saved", "requirement", saved.id, `Requirements for ${names.service(saved.programmeId)}: ${saved.status}`);
      toast("Requirements saved");
    }, "Save requirements");
  }

  function requirementsPanel(programmeId) {
    const records = Hub.store.where("technicalRequirements", (r) => !programmeId || r.programmeId === programmeId);
    const leader = Hub.auth.isLeader();
    return [
      leader && h("p", null, button("Add requirements", () => requirementForm(null, programmeId), { kind: "primary", icon: "plus" })),
      records.length ? records.map((r) => panel(names.service(r.programmeId), facts([["Contact person", r.requestedBy]].concat(REQ_FIELDS.map(([k, l]) => [l, r.requirements[k] || ""]), [["Notes", r.notes]])),
        h("div", { class: "actions" }, badge(r.status), leader && button("Edit", () => requirementForm(r), { kind: "small" })))) : empty("No technical requirements recorded.")
    ];
  }
  Hub.requirements = { panel: requirementsPanel };

  function notices() {
    const today = Hub.store.today();
    const head = Hub.auth.isHead();
    const filter = Hub.ui.select(options.list(CATEGORIES, "All categories"), category, { id: "cat-filter" });
    filter.addEventListener("change", () => { category = filter.value; Hub.app.refresh(); });
    const items = Hub.store.where("announcements", (a) => (!category || a.category === category) && (head || !a.expiresAt || a.expiresAt >= today))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
    return [
      h("div", { class: "filters" }, h("div", { class: "field" }, h("label", { for: "cat-filter" }, "Category"), filter)),
      items.length ? items.map((a) => {
        const read = a.readBy.includes(me());
        return panel(a.title, [
          h("p", { class: "meta" }, h("span", null, a.category), h("span", null, `${names.user(a.authorId)}, ${fmt.date(a.createdAt)}`), a.expiresAt && h("span", null, (a.expiresAt < today ? "Expired " : "Expires ") + fmt.date(a.expiresAt))),
          h("p", null, a.body),
          h("div", { class: "actions" },
            button(read ? "Read (mark unread)" : "Mark as read", () => { Hub.store.update("announcements", a.id, { readBy: read ? a.readBy.filter((x) => x !== me()) : a.readBy.concat(me()) }); toast(read ? "Marked unread" : "Marked as read"); Hub.app.refresh(); }, { kind: "small" + (read ? "" : " primary"), icon: read ? "check" : null }),
            head && button(a.pinned ? "Unpin" : "Pin", () => { Hub.store.update("announcements", a.id, { pinned: !a.pinned }); toast(a.pinned ? "Pinned" : "Unpinned"); Hub.app.refresh(); }, { kind: "small" }),
            head && button("Edit", () => Hub.forms.announcement(a), { kind: "small" }),
            head && button("Delete", () => confirm("Delete announcement", `Delete “${a.title}”?`, "Delete", () => Hub.store.remove("announcements", a.id)), { kind: "small danger" }))
        ], a.pinned && badge("Pinned", "warn"));
      }) : empty("No announcements here.")
    ];
  }

  Hub.screens.announcements = function () {
    return [
      pageHead("Announcements", "Departmental notices and programme coordination.", [Hub.auth.isHead() && button("Create Announcement", () => Hub.forms.announcement(), { kind: "primary", icon: "plus" })]),
      h("div", { class: "tabs" }, [["notices", "Notice board"], ["requirements", "Technical requirements"]].map(([k, l]) => h("button", { type: "button", "aria-current": tab === k ? "page" : null, onclick: () => { tab = k; Hub.app.refresh(); } }, l))),
      tab === "notices" ? notices() : requirementsPanel(),
      h("p", { class: "small muted" }, "Email, SMS and push notifications: not connected in this prototype.")
    ];
  };
})();
