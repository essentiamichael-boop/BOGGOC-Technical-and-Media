/* Notice board and technical requirements for special programmes. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, facts, form, confirm, toast, empty } = Hub.ui;
  const CATEGORIES = ["General", "Service Instructions", "Training", "Equipment", "Safety", "Programme Coordination"];
  const REQ_STATUS = ["Received", "Under Review", "Confirmed", "Needs Clarification"];
  const REQ_FIELDS = [["duration", "Duration"], ["expectedAttendance", "Expected attendance"], ["microphones", "Microphones / instruments"], ["projection", "Projection"], ["media", "Videos / slides"], ["lighting", "Lighting"], ["photography", "Photography / video"], ["livestream", "Livestreaming, if available"], ["power", "Power / equipment needs"]];
  const me = () => Hub.auth.userId;
  let tab = "notices";
  let category = "";

  const dbType = (category) => ({
    "General":"general", "Service Instructions":"instruction", "Training":"reminder",
    "Equipment":"general", "Safety":"urgent", "Programme Coordination":"event"
  })[category] || "general";
  const categoryLabel = (type) => ({
    general:"General", instruction:"Service Instructions", reminder:"Training",
    urgent:"Safety", event:"Programme Coordination"
  })[type] || "General";
  const expiryIso = (date) => date ? new Date(date + "T23:59:59").toISOString() : null;

  Hub.forms.announcement = function (a) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can post announcements", "bad");
    const n = a || { category: "General" };
    form(a ? "Edit announcement" : "Create announcement", [
      { name: "title", label: "Title", value: n.title, required: true, wide: true },
      { name: "body", label: "Message", type: "textarea", value: n.body, required: true },
      { name: "category", label: "Category", type: "select", options: options.list(CATEGORIES), value: n.category },
      { name: "expiresAt", label: "Expiry date (optional)", type: "date", value: n.expiresAt },
      { name: "pinned", label: "Pin to the top", type: "checkbox", value: n.pinned }
    ], async (v) => {
      if (v.expiresAt && v.expiresAt < Hub.store.today()) return { expiresAt: "Choose today or a later date." };
      const type = dbType(v.category);
      const priority = v.pinned ? "important" : v.category === "Safety" ? "urgent" : "normal";
      const expiresAt = expiryIso(v.expiresAt);
      if (a) {
        await Hub.repository.call("edit_announcement", {
          p_announcement_id: a.id, p_title: v.title, p_message: v.body,
          p_announcement_type: type, p_priority: priority, p_expires_at: expiresAt
        });
        if (a.status === "draft") await Hub.repository.call("publish_announcement", { p_announcement_id: a.id });
        Hub.store.applyRemote("update", "announcements", Object.assign({}, a, {
          title: v.title, body: v.body, category: v.category, expiresAt: v.expiresAt,
          pinned: v.pinned, priority, status: "published"
        }));
      } else {
        const id = await Hub.repository.call("create_announcement", {
          p_title: v.title, p_message: v.body, p_announcement_type: type,
          p_priority: priority, p_functional_area_id: null, p_expires_at: expiresAt
        });
        await Hub.repository.call("publish_announcement", { p_announcement_id: id });
        Hub.store.applyRemote("insert", "announcements", {
          id, title: v.title, body: v.body, category: v.category, authorId: me(),
          createdAt: Hub.store.today(), expiresAt: v.expiresAt, pinned: v.pinned,
          priority, publishAt: new Date().toISOString(), readBy: [], status: "published"
        });
      }
      toast("Announcement published");
    }, "Publish announcement");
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
    const items = Hub.store.where("announcements", (a) => (head || a.status === "published") && a.status !== "archived" && (!category || a.category === category) && (head || !a.expiresAt || a.expiresAt >= today))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
    return [
      h("div", { class: "filters" }, h("div", { class: "field" }, h("label", { for: "cat-filter" }, "Category"), filter)),
      items.length ? items.map((a) => {
        const read = a.readBy.includes(me());
        return panel(a.title, [
          h("p", { class: "meta" }, h("span", null, a.category), h("span", null, `${names.user(a.authorId)}, ${fmt.date(a.createdAt)}`), a.expiresAt && h("span", null, (a.expiresAt < today ? "Expired " : "Expires ") + fmt.date(a.expiresAt))),
          h("p", null, a.body),
          h("div", { class: "actions" },
            button(read ? "Read" : "Mark as read", async () => {
              await Hub.repository.call("mark_announcement_as_read", { p_announcement_id: a.id });
              Hub.store.applyRemote("update", "announcements", Object.assign({}, a, { readBy: read ? a.readBy : a.readBy.concat(me()) }));
              toast("Marked as read"); Hub.app.refresh();
            }, { kind: "small" + (read ? "" : " primary"), icon: read ? "check" : null, disabled: read }),
            head && a.status !== "archived" && button(a.pinned ? "Unpin" : "Pin", async () => {
              const priority = a.pinned ? "normal" : "important";
              await Hub.repository.call("edit_announcement", {
                p_announcement_id: a.id, p_title: a.title, p_message: a.body,
                p_announcement_type: dbType(a.category), p_priority: priority,
                p_expires_at: expiryIso(a.expiresAt)
              });
              Hub.store.applyRemote("update", "announcements", Object.assign({}, a, { pinned: !a.pinned, priority }));
              Hub.app.refresh();
            }, { kind: "small" }),
            head && a.status !== "archived" && button("Edit", () => Hub.forms.announcement(a), { kind: "small" }),
            head && a.status !== "archived" && button("Archive", () => confirm("Archive announcement", `Archive “${a.title}”?`, "Archive", async () => {
              await Hub.repository.call("archive_announcement", { p_announcement_id: a.id });
              Hub.store.applyRemote("update", "announcements", Object.assign({}, a, { status: "archived" }));
              toast("Announcement archived");
            }), { kind: "small danger" }))
        ], a.pinned && badge("Pinned", "warn"));
      }) : empty("No announcements here.")
    ];
  }

  Hub.screens.announcements = function () {
    return [
      pageHead("Announcements", "Departmental notices and programme coordination.", [Hub.auth.isHead() && button("Create Announcement", () => Hub.forms.announcement(), { kind: "primary", icon: "plus" })]),
      notices(),
      h("p", { class: "small muted" }, "Email, SMS and push notifications: not connected in this prototype.")
    ];
  };
})();
