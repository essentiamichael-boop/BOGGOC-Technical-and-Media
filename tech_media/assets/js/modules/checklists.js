/* Before / During / After checklists, templates and copying. */
(function () {
  const { h, badge, button, fmt, names, options, select, form, confirm, toast, empty, notice, meter, statusCounts, rules, icon, modal, list, staff } = Hub.ui;
  const STATUSES = ["Not started", "In progress", "Completed", "Blocked", "Not applicable"];
  const PHASES = { before: "Before service", during: "During service", after: "After service" };
  const PRIORITIES = ["Low", "Normal", "High"];
  const me = () => Hub.auth.userId;
  const log = (action, item, summary) => Hub.store.log(me(), action, "checklist", item.serviceId, summary);

  async function copyInto(service, sourceId) {
    const template = Hub.store.get("checklistTemplates", sourceId);
    const [hh, mm] = service.startTime.split(":").map(Number);
    const sourceItems = (template
      ? Object.entries(template.phases).flatMap(([phase, items]) => items.map(item => Object.assign({}, item, { phase })))
      : Hub.store.where("checklistItems", item => item.serviceId === sourceId)).filter(item => Hub.auth.manages(item.functionalAreaId));
    for (const item of sourceItems) {
      const total = Math.min(1439, Math.max(0, hh * 60 + mm + (item.offsetMin || 0)));
      const time = String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
      const dueAt = template ? service.date + "T" + time : service.date + String(item.dueAt || "").slice(10);
      const assigneeId = staff.problem(item.assigneeId, { areaId: item.functionalAreaId }) ? "" : item.assigneeId || "";
      const remote = await Hub.repository.insert("service_checklist_items", {
        service_id: service.id, template_item_id: template ? item.id : item.templateItemId || null,
        title: item.title, description: item.description || null, phase: item.phase,
        functional_area_id: item.functionalAreaId || null, assigned_to: assigneeId || null,
        status: "not_started", priority: String(item.priority || "Normal").toLowerCase(),
        is_required: item.required !== false, due_at: dueAt ? new Date(dueAt).toISOString() : null, progress_note: null, sort_order: item.sortOrder || 0
      });
      Hub.store.applyRemote("insert", "checklistItems", {
        id: remote.id, serviceId: service.id, templateItemId: remote.template_item_id, phase: remote.phase,
        title: remote.title, description: remote.description || "", functionalAreaId: remote.functional_area_id,
        assigneeId: remote.assigned_to || "", priority: String(remote.priority || "normal").replace(/_/g, " ").replace(/^./, x => x.toUpperCase()),
        required: remote.is_required, dueAt: remote.due_at, status: "Not started", note: "", completedAt: null, completedBy: null
      });
    }
  }

  async function setStatus(item, status, note) {
    if (!Hub.auth.canUpdateTask(item) || (status === "Not applicable" && !Hub.auth.manages(item.functionalAreaId))) return toast("Your role cannot change this check", "bad");
    const dbStatus = ({ "Not started":"not_started", "In progress":"in_progress", "Completed":"completed", "Blocked":"blocked", "Not applicable":"not_applicable" })[status];
    const patch = { status: dbStatus, completed_at: status === "Completed" ? new Date().toISOString() : null,
      completed_by: status === "Completed" ? me() : null };
    if (note !== undefined) patch.progress_note = note || null;
    try {
      let remote;
      if (Hub.auth.manages(item.functionalAreaId)) {
        remote = await Hub.repository.update("service_checklist_items", item.id, patch);
      } else {
        await Hub.repository.call("update_my_checklist_item", { p_item_id: item.id, p_status: dbStatus, p_note: note === undefined ? item.note || null : note || null });
        remote = { completed_at: patch.completed_at, completed_by: patch.completed_by };
      }
      const local = Object.assign({}, item, { status, completedAt: remote.completed_at, completedBy: remote.completed_by, note: note === undefined ? item.note : note });
      Hub.store.applyRemote("update", "checklistItems", local);
      log(status === "Completed" ? "completed" : "updated", local, status === "Completed" ? `Completed “${item.title}”` : `Changed “${item.title}” from ${item.status} to ${status}`);
      toast(`${item.title}: ${status}`);
      Hub.app.refresh();
    } catch (error) {
      console.error(error);
      toast(error.message || "Checklist update failed", "bad");
    }
  }

  // Blocked and Not applicable both need a reason
  function askReason(item, status) {
    form(status === "Blocked" ? "Report a blocker" : "Mark not applicable", [
      { name: "note", label: status === "Blocked" ? "What is blocking this check?" : "Why does it not apply?", type: "textarea", required: true, value: item.status === status ? item.note : "" }
    ], async (v) => { await setStatus(item, status, v.note); }, "Save");
  }

  function editItem(service, item, phase) {
    if (!Hub.auth.isLeader() || (item && !Hub.auth.manages(item.functionalAreaId))) return toast("Your role cannot edit this check", "bad");
    const i = item || { phase, priority: "Normal", required: true, functionalAreaId: "", dueAt: `${service.date}T${service.startTime}` };
    const allowed = options.areas().filter(([id]) => Hub.auth.manages(id));
    form(item ? "Edit check" : "Add check", [
      { name: "title", label: "Title", value: i.title, required: true, wide: true },
      { name: "description", label: "Description (optional)", type: "textarea", value: i.description },
      { name: "phase", label: "Phase", type: "select", options: Object.entries(PHASES), value: i.phase },
      { name: "functionalAreaId", label: "Functional area", type: "select", options: allowed, value: i.functionalAreaId || (allowed[0] || [""])[0], required: true },
      { name: "assigneeId", label: "Assigned person", type: "select", options: (v) => staff.choices({ areaId: v.functionalAreaId || (allowed[0] || [""])[0] }, v.assigneeId, "Unassigned"), value: i.assigneeId || "" },
      { name: "dueAt", label: "Due", type: "datetime-local", value: i.dueAt, required: true },
      { name: "priority", label: "Priority", type: "select", options: options.list(PRIORITIES), value: i.priority },
      { name: "required", label: "Required check", type: "checkbox", value: i.required },
      { name: "note", label: "Note (optional)", type: "textarea", value: i.note }
    ], async (v) => {
      if (!Hub.store.get("services", service.id) || (item && !Hub.store.get("checklistItems", item.id))) return { title: "This service or check no longer exists." };
      if (!Hub.auth.manages(v.functionalAreaId) || !Hub.store.get("functionalAreas", v.functionalAreaId)) return { functionalAreaId: "Choose a functional area you manage." };
      const historic = item && rules.isDone(item) && v.assigneeId === item.assigneeId && v.functionalAreaId === item.functionalAreaId;
      const problem = historic ? "" : staff.problem(v.assigneeId, { areaId: v.functionalAreaId });
      if (problem) return { assigneeId: problem };
      const payload = {
        service_id: service.id, template_item_id: item ? item.templateItemId || null : null,
        title: v.title, description: v.description || null, phase: v.phase,
        functional_area_id: v.functionalAreaId || null, assigned_to: v.assigneeId || null,
        due_at: v.dueAt ? new Date(v.dueAt).toISOString() : null, priority: String(v.priority || "Normal").toLowerCase(),
        is_required: !!v.required, progress_note: v.note || null
      };
      const remote = item
        ? await Hub.repository.update("service_checklist_items", item.id, payload)
        : await Hub.repository.insert("service_checklist_items", Object.assign({}, payload, { status: "not_started" }));
      const saved = item
        ? Hub.store.applyRemote("update", "checklistItems", Object.assign({}, item, v))
        : Hub.store.applyRemote("insert", "checklistItems", Object.assign({ serviceId: service.id, templateItemId: remote.template_item_id, status: "Not started", completedAt: null, completedBy: null }, v, { id: remote.id }));
      log("updated", saved, `${item ? "Edited" : "Added"} check “${saved.title}”`);
      toast("Check saved");
    });
  }

  function row(service, item) {
    const auth = Hub.auth;
    const can = auth.canUpdateTask(item);
    const supervisor = auth.manages(item.functionalAreaId);
    const done = item.status === "Completed";
    const allowedStatuses = supervisor ? STATUSES : item.status === "Not started" ? ["Not started", "In progress", "Blocked"]
      : item.status === "In progress" ? ["In progress", "Completed", "Blocked"]
      : item.status === "Blocked" ? ["Blocked", "In progress"] : [item.status];
    const status = select(allowedStatuses.map((s) => [s, s]), item.status,
      { id: "status-" + item.id, "aria-label": "Status of " + item.title, disabled: !can });
    status.addEventListener("change", () => {
      const next = status.value;
      status.value = item.status;
      if (next === "Blocked" || next === "Not applicable") askReason(item, next);
      else setStatus(item, next);
    });
    return h("div", { class: "check-item" + (rules.needsAttention(item) ? " flagged" : ""), id: item.id },
      h("button", { type: "button", class: "tick", id: "tick-" + item.id, "aria-pressed": String(done), disabled: !can || item.status === "Not applicable" || (!supervisor && item.status !== "In progress"),
        "aria-label": `${done ? "Reverse completion of" : "Mark complete:"} ${item.title}`, onclick: () => setStatus(item, done ? "Not started" : "Completed") }, done ? icon("check") : null),
      h("div", null,
        h("h3", null, item.title),
        item.description && h("p", { class: "small" }, item.description),
        h("div", { class: "meta" }, badge(item.status), rules.needsAttention(item) && badge("Needs attention now", "bad"), !rules.isDone(item) && item.assigneeId && !staff.active(item.assigneeId) && badge("Needs reassignment", "bad"), !item.required && h("span", null, "Optional"),
          h("span", null, names.user(item.assigneeId)), h("span", null, names.area(item.functionalAreaId)), h("span", null, "Due " + fmt.dateTime(item.dueAt)), h("span", null, item.priority + " priority")),
        done && h("div", { class: "meta" }, `Completed ${fmt.dateTime(item.completedAt)} by ${names.user(item.completedBy)}`),
        item.note && h("p", { class: "note" }, item.note)),
      h("div", { class: "side" }, status,
        can && h("div", { class: "actions" },
          button("Note", () => form("Note on " + item.title, [{ name: "note", label: "Note", type: "textarea", value: item.note }], async (v) => { await setStatus(item, item.status, v.note); log("noted", item, `Added a note to “${item.title}”`); toast("Note saved"); }), { kind: "small" }),
          supervisor && button("Edit", () => editItem(service, item), { kind: "small" }),
          supervisor && button("Remove", () => confirm("Remove check", `Remove “${item.title}” from this service?`, "Remove", async () => { await Hub.repository.remove("service_checklist_items", item.id); Hub.store.applyRemote("delete", "checklistItems", item); log("removed", item, `Removed check “${item.title}”`); }), { kind: "small danger" }))));
  }

  function view(service, phase) {
    if (!PHASES[phase]) phase = "before";
    const all = Hub.store.where("checklistItems", (i) => i.serviceId === service.id);
    const items = all.filter((i) => i.phase === phase).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const leader = Hub.auth.isLeader();
    const copy = () => {
      const sources = Hub.store.where("checklistTemplates", (t) => t.active).map((t) => [t.id, "Template: " + t.name])
        .concat(options.services().filter(([id]) => id !== service.id && Hub.store.where("checklistItems", (i) => i.serviceId === id).length));
      form("Copy a checklist", [{ name: "source", label: "Copy checks from", type: "select", options: sources, required: true, wide: true, hint: "Checks are added as Not started. You can edit or remove them before use." }],
        async (v) => { await copyInto(service, v.source); toast("Checklist copied"); }, "Copy checklist");
    };
    const saveTemplate = () => form("Save as template", [{ name: "name", label: "Template name", required: true, wide: true }], async (v) => {
      const start = new Date(`${service.date}T${service.startTime}`);
      const templateItems = [];
      Object.keys(PHASES).forEach(phase => {
        all.filter(item => item.phase === phase).forEach(item => {
          templateItems.push({
            title: item.title, description: item.description || null, phase,
            functional_area_id: item.functionalAreaId || null,
            priority: String(item.priority || "Normal").toLowerCase(),
            is_required: item.required !== false, sort_order: templateItems.length,
            offset_minutes: Math.round((new Date(item.dueAt) - start) / 60000)
          });
        });
      });
      const remote = await Hub.repository.call("create_checklist_template_with_items", {
        p_name: v.name, p_description: `Template saved from ${service.title}`, p_items: templateItems
      });
      const savedPhases = { before: [], during: [], after: [] };
      (remote.items || []).forEach(row => {
        savedPhases[row.phase].push({
          id: row.id, title: row.title, description: row.description || "",
          functionalAreaId: row.functional_area_id, priority: String(row.priority || "normal").replace(/_/g, " ").replace(/^./, x => x.toUpperCase()),
          required: row.is_required, offsetMin: row.offset_minutes || 0, sortOrder: row.sort_order || 0
        });
      });
      Hub.store.applyRemote("insert", "checklistTemplates", {
        id: remote.template.id, name: remote.template.name, serviceType: service.type,
        phases: savedPhases, active: true
      });
      toast("Template saved");
    });
    const c = statusCounts(all);
    return [
      h("section", { class: "panel" },
        h("header", null, h("h2", null, `Overall progress: ${c.percent}%`), h("div", { class: "actions" },
          Hub.auth.isHead() && button("Copy a checklist", copy, { kind: "small" }),
          Hub.auth.isHead() && all.length > 0 && button("Save as template", saveTemplate, { kind: "small" }),
          leader && button("Add check", () => editItem(service, null, phase), { kind: "small primary", icon: "plus" }))),
        meter(all, (i) => `#/services/${service.id}/checklist/${i.phase}`)),
      all.some(rules.needsAttention) && notice(`${all.filter(rules.needsAttention).length} required before-service check(s) are still open with the start time near or passed.`, "danger"),
      h("nav", { class: "tabs", "aria-label": "Checklist phases" }, Object.entries(PHASES).map(([k, l]) => {
        const p = statusCounts(all.filter((i) => i.phase === k));
        return h("a", { href: `#/services/${service.id}/checklist/${k}`, "aria-current": k === phase ? "page" : null }, `${l} (${p.completed}/${p.applicable})`);
      })),
      h("section", { class: "panel" }, items.length ? items.map((i) => row(service, i)) : empty("No checks in this phase yet.", leader && button("Add check", () => editItem(service, null, phase), { kind: "primary" }))),
      activity(service)
    ];
  }

  function activity(service) {
    const entries = Hub.store.where("activityLog", (a) => a.entityType === "checklist" && a.entityId === service.id).slice(0, 15);
    return h("section", { class: "panel" }, h("header", null, h("h2", null, "Checklist history")),
      list(entries.map((a) => [h("div", { class: "main" }, `${names.user(a.actorId)}: ${a.summary}`), h("span", { class: "small muted" }, fmt.dateTime(a.timestamp))]), "No changes recorded yet."));
  }

  Hub.checklists = { view, copyInto, PHASES, PRIORITIES };
})();
