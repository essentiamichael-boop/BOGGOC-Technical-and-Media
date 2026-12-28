/* Duty Roster: assignments by service, area or worker, plus My Duties. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, table, filtered, matches, form, toast, empty, notice, rules, staff } = Hub.ui;
  const STATUSES = ["Not started", "In progress", "Completed", "Blocked", "Cancelled"];
  const state = { q: "", status: "", area: "" };
  let view = "service";
  const me = () => Hub.auth.userId;

  Hub.forms.duty = function (duty, preset) {
    if (!Hub.auth.isLeader() || (duty && !Hub.auth.manages(duty.functionalAreaId))) return toast("Your role cannot assign or edit this duty", "bad");
    const d = Object.assign({ serviceId: "", priority: "Normal", status: "Not started", functionalAreaId: "", assigneeId: "", backupAssigneeId: "" }, preset, duty);
    const areas = options.areas().filter(([id]) => Hub.auth.manages(id));
    // The Department Head may use any active worker; a Team Leader only people in the chosen area
    const limits = (v) => ({ areaId: Hub.auth.isHead() ? "" : v.functionalAreaId || d.functionalAreaId || (areas[0] || [""])[0], electrical: !!v.electrical });
    form(duty ? "Edit duty" : "Assign duty", [
      { name: "title", label: "Task / duty title", value: d.title, required: true, wide: true },
      { name: "serviceId", label: "Service", type: "select", options: options.services("Standalone department task"), value: d.serviceId },
      { name: "functionalAreaId", label: "Functional area", type: "select", options: areas, value: d.functionalAreaId || (areas[0] || [""])[0], required: true },
      { name: "assigneeId", label: "Assigned worker", type: "select", options: (v) => staff.choices(limits(v), v.assigneeId, "Unassigned"), value: d.assigneeId },
      { name: "backupAssigneeId", label: "Backup worker (optional)", type: "select", options: (v) => staff.choices(limits(v), v.backupAssigneeId, "No backup"), value: d.backupAssigneeId },
      { name: "dueAt", label: "Due date and time", type: "datetime-local", value: d.dueAt || `${(Hub.store.get("services", d.serviceId) || {}).date || Hub.store.today()}T08:00`, required: true },
      { name: "priority", label: "Priority", type: "select", options: options.list(["Low", "Normal", "High"]), value: d.priority },
      { name: "status", label: "Status", type: "select", options: options.list(STATUSES), value: d.status },
      { name: "needsBackup", label: "A backup is required", type: "checkbox", value: d.needsBackup },
      { name: "electrical", label: "Involves electrical installation, repair or hazardous work", type: "checkbox", value: d.electrical, wide: true, hint: "Only competent, authorised people may do this work. This check is a demo safeguard, not real security." },
      { name: "collaboratorIds", label: "Collaborators (optional)", type: "multi", options: (v) => staff.choices(limits(v), v.collaboratorIds), value: d.collaboratorIds },
      { name: "instructions", label: "Instructions", type: "textarea", value: d.instructions }
    ], async (v) => {
      if (v.backupAssigneeId && v.backupAssigneeId === v.assigneeId) return { backupAssigneeId: "Choose someone other than the assigned worker." };
      if (duty && !Hub.store.get("dutyAssignments", duty.id)) return { title: "This duty no longer exists." };
      if (v.serviceId && !Hub.store.get("services", v.serviceId)) return { serviceId: "That service no longer exists. Choose another." };
      if (!Hub.auth.manages(v.functionalAreaId) || !Hub.store.get("functionalAreas", v.functionalAreaId)) return { functionalAreaId: "Choose a functional area you manage." };
      // A finished duty may keep the people already recorded on it; any new choice must be eligible
      const was = duty ? [duty.assigneeId, duty.backupAssigneeId, ...(duty.collaboratorIds || [])] : [];
      const finished = duty && ["Completed", "Cancelled"].includes(v.status) && v.functionalAreaId === duty.functionalAreaId && v.electrical === !!duty.electrical;
      const bad = (id) => (finished && was.includes(id) ? "" : staff.problem(id, limits(v)));
      if (bad(v.assigneeId)) return { assigneeId: bad(v.assigneeId) };
      if (bad(v.backupAssigneeId)) return { backupAssigneeId: bad(v.backupAssigneeId) };
      const collaborator = v.collaboratorIds.map(bad).find(Boolean);
      if (collaborator) return { collaboratorIds: collaborator };
      if (v.collaboratorIds.some((id) => id === v.assigneeId || id === v.backupAssigneeId)) return { collaboratorIds: "The assigned or backup worker cannot also be a collaborator." };
      const same = Hub.store.where("dutyAssignments", (x) => (!duty || x.id !== duty.id) && x.status !== "Cancelled" && x.serviceId === v.serviceId && x.functionalAreaId === v.functionalAreaId && x.assigneeId === v.assigneeId && x.dueAt === v.dueAt && x.title.toLowerCase() === v.title.toLowerCase());
      if (same.length) return { title: "This duty is already assigned for the same service, person and time." };
      const before = duty ? duty.assigneeId : "";
      const toDb = (value) => String(value || "").toLowerCase().replace(/ /g, "_");
      const payload = {
        service_id: v.serviceId || null, title: v.title, instructions: v.instructions || null,
        assigned_to: v.assigneeId || null, backup_worker_id: v.backupAssigneeId || null,
        functional_area_id: v.functionalAreaId, assigned_by: Hub.auth.userId, due_at: v.dueAt || null,
        priority: toDb(v.priority), status: ({ "Not started":"assigned", "In progress":"in_progress", "Completed":"completed", "Blocked":"blocked", "Cancelled":"cancelled" })[v.status] || "assigned",
        needs_backup: !!v.needsBackup, electrical: !!v.electrical,
        collaborator_ids: v.collaboratorIds || [], progress_note: v.note || null
      };
      const remote = duty
        ? await Hub.repository.update("duty_assignments", duty.id, payload)
        : await Hub.repository.insert("duty_assignments", payload);
      const saved = duty
        ? Hub.store.applyRemote("update", "dutyAssignments", Object.assign({}, duty, v))
        : Hub.store.applyRemote("insert", "dutyAssignments", Object.assign({}, v, { id: remote.id }));
      const change = duty && before !== v.assigneeId ? `Reassigned “${saved.title}” from ${names.user(before)} to ${names.user(v.assigneeId)}`
        : duty ? `Updated duty “${saved.title}”` : `Assigned “${saved.title}” to ${names.user(v.assigneeId)}`;
      Hub.store.log(me(), "assigned", "duty", saved.id, change);
      toast("Duty saved");
    }, "Save duty");
  };

  function actions(d) {
    if (!Hub.auth.canUpdateTask(d)) return "View only";
    const invalid = rules.dutyProblems(d).length > 0;
    const blockedTitle = invalid ? "Reassign first: someone on this duty is no longer eligible" : null;
    const move = (status) => () => {
      if (!Hub.auth.canUpdateTask(d) || rules.dutyProblems(d).length) return toast(blockedTitle || "Your role cannot change this duty", "bad");
      const dbStatus = ({ "Not started":"assigned", "In progress":"in_progress", "Completed":"completed", "Blocked":"blocked", "Cancelled":"cancelled" })[status];
      const saveStatus = Hub.auth.manages(d.functionalAreaId)
        ? Hub.repository.update("duty_assignments", d.id, { status: dbStatus, completed_at: status === "Completed" ? new Date().toISOString() : null })
        : Hub.repository.call("update_my_duty_assignment", { p_assignment_id: d.id, p_status: dbStatus });
      saveStatus.then(() => {
        Hub.store.applyRemote("update", "dutyAssignments", Object.assign({}, d, { status, completedAt: status === "Completed" ? new Date().toISOString() : null }));
        Hub.store.log(me(), "updated", "duty", d.id, `Marked “${d.title}” ${status}`);
      toast(`${d.title}: ${status}`);
        Hub.app.refresh();
      }).catch(error => { console.error(error); toast(error.message || "Duty update failed", "bad"); });
    };
    const note = () => form("Update duty", [
      { name: "status", label: "Status", type: "select", options: options.list(invalid ? [...new Set([d.status, "Blocked"])] : STATUSES.filter((s) => s !== "Cancelled")), value: d.status },
      { name: "note", label: "Note or blocker", type: "textarea", value: d.note }
    ], async (v) => {
      if (v.status === "Blocked" && !v.note) return { note: "Say what is blocking this duty." };
      if (invalid && v.status !== d.status && v.status !== "Blocked") return { status: blockedTitle };
      const dbStatus = ({ "Not started":"assigned", "In progress":"in_progress", "Completed":"completed", "Blocked":"blocked", "Cancelled":"cancelled" })[v.status];
      if (Hub.auth.manages(d.functionalAreaId)) await Hub.repository.update("duty_assignments", d.id, { status: dbStatus, progress_note: v.note || null });
      else await Hub.repository.call("update_my_duty_assignment", { p_assignment_id: d.id, p_status: dbStatus });
      Hub.store.applyRemote("update", "dutyAssignments", Object.assign({}, d, v));
      Hub.store.log(me(), "updated", "duty", d.id, `Updated “${d.title}” (${v.status})`);
      toast("Duty updated");
    });
    return h("div", { class: "actions" },
      d.status !== "Completed" ? button("Complete", move("Completed"), { kind: "small primary", disabled: invalid, title: blockedTitle })
        : button("Reopen", move("Not started"), { kind: "small", disabled: invalid, title: blockedTitle }),
      button("Note", note, { kind: "small" }),
      Hub.auth.manages(d.functionalAreaId) && button("Edit", () => Hub.forms.duty(d), { kind: "small" }));
  }

  const dutyTable = (duties) => table([
    ["Duty", (d) => h("div", null, h("strong", null, d.title), h("div", { class: "small muted" }, names.area(d.functionalAreaId) + ", " + d.priority + " priority"), d.instructions && h("div", { class: "small" }, d.instructions), d.note && h("div", { class: "note" }, d.note))],
    ["Service", (d) => (d.serviceId ? link(names.service(d.serviceId), "#/services/" + d.serviceId) : "Department task")],
    ["Worker", (d) => h("div", null, d.assigneeId ? names.user(d.assigneeId) : badge("Unassigned"),
      d.backupAssigneeId ? h("div", { class: "small muted" }, "Backup: " + names.user(d.backupAssigneeId)) : d.needsBackup ? h("div", null, badge("No backup")) : null,
      (d.collaboratorIds || []).length ? h("div", { class: "small muted" }, "With: " + d.collaboratorIds.map(names.user).join(", ")) : null,
      rules.dutyReview(d).length ? h("div", null, badge("Needs review", "bad"), h("div", { class: "small" }, rules.dutyReview(d).join("; "))) : null)],
    ["Due", (d) => fmt.dateTime(d.dueAt)],
    ["Status", (d) => h("div", { class: "actions" }, badge(d.status), rules.isOverdue(d) && badge("Overdue"))],
    ["Actions", actions]
  ], duties, "No duties here yet.");

  Hub.roster = { table: dutyTable };

  Hub.screens.roster = function () {
    const auth = Hub.auth;
    const worker = auth.role === "worker";
    const all = Hub.store.where("dutyAssignments", (d) => (worker ? auth.owns(d) : auth.isHead() || auth.manages(d.functionalAreaId) || auth.owns(d)));
    const gaps = all.filter((d) => !rules.isDone(d));
    const views = worker ? [] : [["service", "By service and date"], ["area", "By functional area"], ["worker", "By worker"], ["mine", "My Duties"]];
    if (worker) view = "mine"; else if (!views.some(([k]) => k === view)) view = "service";
    return [
      pageHead(worker ? "My Duties" : "Duty Roster", worker ? "What you have been asked to do." : "Who is doing what, and where cover is missing.",
        [auth.isLeader() && button("Assign Duty", () => Hub.forms.duty(), { kind: "primary", icon: "plus" })]),
      !worker && notice(`${gaps.filter((d) => !d.assigneeId).length} unassigned duty(ies). ${gaps.filter((d) => d.needsBackup && !d.backupAssigneeId).length} still need a required backup.`, "", "roster"),
      all.some((d) => rules.dutyReview(d).length) && notice(`${all.filter((d) => rules.dutyReview(d).length).length} duty(ies) have someone who is inactive or no longer authorised. A Department Head or the area's supervisor must reassign or escalate.`, "danger"),
      all.some((d) => d.electrical && !rules.isDone(d)) && notice("Electrical work must only be performed by competent, authorised persons. Keep unsafe equipment out of use.", "danger"),
      views.length ? h("div", { class: "tabs" }, views.map(([k, l]) => h("button", { type: "button", "aria-current": view === k ? "page" : null, onclick: () => { view = k; Hub.app.refresh(); } }, l))) : null,
      filtered([
        { key: "q", label: "Search duties or workers" },
        { key: "status", label: "Status", type: "select", options: options.list(STATUSES, "All statuses") },
        { key: "area", label: "Functional area", type: "select", options: options.areas("All areas") }
      ], state, (f) => {
        let duties = all.filter((d) => matches(d.title + " " + names.user(d.assigneeId), f.q) && (!f.status || d.status === f.status) && (!f.area || d.functionalAreaId === f.area))
          .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
        if (view === "mine") return panel("My Duties", dutyTable(duties.filter(auth.owns.bind(auth))));
        const key = { service: (d) => names.service(d.serviceId), area: (d) => names.area(d.functionalAreaId), worker: (d) => names.user(d.assigneeId) }[view];
        const groups = new Map();
        duties.forEach((d) => { if (!groups.has(key(d))) groups.set(key(d), []); groups.get(key(d)).push(d); });
        return groups.size ? [...groups].map(([name, rows]) => panel(name, dutyTable(rows))) : empty("No duties match these filters.");
      })
    ];
  };
})();
