/* Fault reporting and tracking. Reporting only: no repair instructions. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, toast, empty, notice, rules, staff } = Hub.ui;
  const PRIORITY = ["Low", "Normal", "High", "Critical"];
  const STATUS = ["Reported", "Acknowledged", "In Progress", "Awaiting Parts/Support", "Resolved", "Closed"];
  const DAYS_TO_TARGET = { Critical: 1, High: 3, Normal: 7, Low: 14 };
  const SAFETY = "Electrical hazard: stop using unsafe equipment. Isolate it only if it is safe and you are authorised. Report it to the appropriate competent person. Do not attempt a repair unless you are competent and authorised.";
  const state = { q: "", priority: "", queue: "open" };
  const me = () => Hub.auth.userId;
  const addDays = (n) => { const d = new Date(Hub.store.today() + "T12:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  Hub.forms.fault = function (fault, preset) {
    const f = Object.assign({ priority: "Normal", equipmentId: "", assignedTo: "" }, preset, fault);
    const equipment = [["", "Not in the register"]].concat(Hub.store.all("equipment").map((e) => [e.id, e.name]));
    form(fault ? "Edit fault" : "Report a Fault", [
      { name: "title", label: "Issue title", value: f.title, required: true, wide: true },
      { name: "description", label: "Description", type: "textarea", value: f.description, required: true },
      { name: "equipmentId", label: "Affected equipment", type: "select", options: equipment, value: f.equipmentId },
      { name: "systemName", label: "Or affected system", value: f.systemName },
      { name: "location", label: "Location", value: f.location, required: true },
      { name: "reportedAt", label: "Date and time reported", type: "datetime-local", value: (f.reportedAt || Hub.store.now()).slice(0, 16), required: true },
      { name: "priority", label: "Priority", type: "select", options: options.list(PRIORITY), value: f.priority },
      { name: "impact", label: "Operational impact", value: f.impact },
      Hub.auth.isLeader() && { name: "assignedTo", label: "Assigned person", type: "select", options: (v) => staff.choices({ electrical: !!v.electrical }, v.assignedTo, "Unassigned"), value: f.assignedTo },
      Hub.auth.isLeader() && { name: "dueAt", label: "Target resolution date", type: "date", value: f.dueAt, hint: "Left blank, it follows the priority." },
      { name: "electrical", label: "This is an electrical hazard or electrical system", type: "checkbox", value: f.electrical, wide: true }
    ], (v) => {
      if (fault && !Hub.store.get("faultReports", fault.id)) return { title: "This fault no longer exists." };
      if (v.equipmentId && !Hub.store.get("equipment", v.equipmentId)) return { equipmentId: "That equipment record no longer exists." };
      if (v.reportedAt > Hub.store.now().slice(0, 16)) return { reportedAt: "The report time cannot be in the future." };
      // Never block a hazard report because of an old assignment: it is flagged for review instead
      const historic = fault && !rules.isOpenFault(fault) && v.assignedTo === fault.assignedTo && !!v.electrical === !!fault.electrical;
      const problem = historic ? "" : staff.problem(v.assignedTo, { electrical: v.electrical });
      if (problem) return { assignedTo: problem };
      v.dueAt = v.dueAt || addDays(DAYS_TO_TARGET[v.priority]);
      v.updatedAt = Hub.store.now();
      const saved = fault ? Hub.store.update("faultReports", fault.id, v) : Hub.store.insert("faultReports", "fault",
        Object.assign({ reportedBy: me(), assignedTo: "", status: "Reported", resolutionNotes: "", resolvedAt: "", updates: [], serviceId: (preset || {}).serviceId || "" }, v));
      Hub.store.log(me(), "reported", "fault", saved.id, `${fault ? "Edited" : "Reported"} “${saved.title}”`);
      toast(saved.electrical ? "Saved. Keep the unsafe equipment out of use." : "Fault saved", saved.electrical ? "bad" : "");
      if (!fault) Hub.app.go("#/faults/" + saved.id);
    }, fault ? "Save changes" : "Submit report");
  };

  const canUpdate = (f) => Hub.auth.isHead() || (Hub.auth.role === "lead" && (f.assignedTo === me() || (Hub.store.get("users", f.assignedTo) || { functionalAreaIds: [] }).functionalAreaIds.some((a) => Hub.auth.manages(a)) || !f.assignedTo)) || (Hub.auth.role !== "viewer" && !!me() && f.assignedTo === me());

  function updateStatus(f) {
    if (!canUpdate(f)) return toast("Your role cannot update this fault", "bad");
    form("Update fault", [
      { name: "status", label: "Status", type: "select", options: options.list(STATUS), value: f.status },
      Hub.auth.isLeader() && { name: "assignedTo", label: "Assigned person", type: "select", options: (v) => staff.choices({ electrical: f.electrical }, v.assignedTo, "Unassigned"), value: f.assignedTo },
      { name: "comment", label: "Comment / action taken", type: "textarea" },
      { name: "resolutionNotes", label: "Resolution notes (required to resolve or close)", type: "textarea", value: f.resolutionNotes }
    ], (v) => {
      const assigned = v.assignedTo === undefined ? f.assignedTo : v.assignedTo;
      const closing = ["Resolved", "Closed"].includes(v.status);
      const historic = !rules.isOpenFault(f) && closing && assigned === f.assignedTo;
      const problem = historic ? "" : staff.problem(assigned, { electrical: f.electrical });
      if (problem) return { [v.assignedTo === undefined ? "status" : "assignedTo"]: problem };
      if (closing && !v.resolutionNotes) return { resolutionNotes: "Record how the fault was resolved." };
      const text = [`Status: ${f.status} to ${v.status}.`, assigned !== f.assignedTo ? `Assigned to ${names.user(assigned)}.` : "", v.comment].filter(Boolean).join(" ");
      Hub.store.update("faultReports", f.id, {
        status: v.status, assignedTo: assigned, resolutionNotes: v.resolutionNotes, updatedAt: Hub.store.now(),
        resolvedAt: closing ? f.resolvedAt || Hub.store.now() : "",
        updates: f.updates.concat({ at: Hub.store.now(), by: me(), text })
      });
      Hub.store.log(me(), "updated", "fault", f.id, `Updated “${f.title}” to ${v.status}`);
      toast("Fault updated");
    }, "Save update");
  }

  const comment = (f) => form("Add a comment", [{ name: "text", label: "Comment", type: "textarea", required: true }], (v) => {
    Hub.store.update("faultReports", f.id, { updatedAt: Hub.store.now(), updates: f.updates.concat({ at: Hub.store.now(), by: me(), text: v.text }) });
    Hub.store.log(me(), "commented", "fault", f.id, `Commented on “${f.title}”`);
    toast("Comment added");
  });

  const faultTable = (faults) => table([
    ["Issue", (f) => link(f.title, "#/faults/" + f.id)],
    ["Equipment / system", (f) => (f.equipmentId ? names.equipment(f.equipmentId) : f.systemName || "Not linked")],
    ["Priority", (f) => badge(f.priority)],
    ["Assigned", (f) => h("div", null, names.user(f.assignedTo), rules.faultReview(f).length ? h("div", null, badge("Needs review", "bad")) : null)],
    ["Status", (f) => h("div", { class: "actions" }, badge(f.status), rules.isOverdueFault(f) && badge("Overdue"))],
    ["Last update", (f) => fmt.dateTime(f.updatedAt)]
  ], faults, "No faults here.");

  Hub.faults = { table: faultTable };

  function detail(f) {
    return [
      h("p", null, link("Back to all faults", "#/faults")),
      pageHead(f.title, "Reported " + fmt.dateTime(f.reportedAt), [badge(f.priority + " priority", badgeTone(f.priority)), badge(f.status), rules.isOverdueFault(f) && badge("Overdue"),
        canUpdate(f) && button("Update status", () => updateStatus(f), { kind: "primary" }),
        button("Add comment", () => comment(f)),
        (Hub.auth.isHead() || (f.reportedBy === me() && f.status === "Reported")) && button("Edit report", () => Hub.forms.fault(f))]),
      f.electrical && notice(SAFETY, "danger"),
      f.electrical && h("p", { class: "small muted" }, "The authorisation check here is a demo safeguard only, not real access control."),
      rules.faultReview(f).length > 0 && notice(`Needs review. ${rules.faultReview(f).join("; ")}. A Department Head or authorised supervisor must reassign or escalate this fault.`, "danger"),
      h("div", { class: "grid2" },
        panel("Report", facts([["Description", f.description], ["Equipment", f.equipmentId ? link(names.equipment(f.equipmentId), "#/equipment/" + f.equipmentId) : "Not linked"], ["System", f.systemName], ["Location", f.location],
          ["Reporter", names.user(f.reportedBy)], ["Impact", f.impact], ["Assigned to", names.user(f.assignedTo)], ["Target date", fmt.date(f.dueAt)], ["Resolution notes", f.resolutionNotes], ["Resolved", f.resolvedAt ? fmt.dateTime(f.resolvedAt) : ""]])),
        panel("Updates and resolution history", list(f.updates.slice().reverse().map((u) => [h("div", { class: "main" }, u.text, h("div", { class: "meta" }, `${names.user(u.by)}, ${fmt.dateTime(u.at)}`))]), "No updates yet.")))
    ];
  }
  const badgeTone = (p) => (p === "Critical" ? "bad" : p === "High" ? "warn" : "");

  Hub.screens.faults = function ([id]) {
    const worker = Hub.auth.role === "worker";
    const visible = (f) => !worker || f.reportedBy === me() || f.assignedTo === me();
    if (id) {
      const f = Hub.store.get("faultReports", id);
      return f && visible(f) ? detail(f) : empty("That fault is not available to this role.", link("Back to faults", "#/faults", "primary"));
    }
    return [
      pageHead("Maintenance & Faults", worker ? "Faults you reported or were assigned." : "Track every fault from report to resolution. Records are never deleted.",
        [button("Report a Fault", () => Hub.forms.fault(), { kind: "primary", icon: "plus" })]),
      notice(SAFETY, "danger"),
      filtered([
        { key: "queue", label: "Queue", type: "select", options: [["open", "Open issues"], ["overdue", "Overdue"], ["done", "Resolved and closed"], ["all", "All records"]] },
        { key: "q", label: "Search" },
        { key: "priority", label: "Priority", type: "select", options: options.list(PRIORITY, "All priorities") }
      ], state, (s) => {
        const test = { open: rules.isOpenFault, overdue: rules.isOverdueFault, done: (f) => !rules.isOpenFault(f), all: () => true }[s.queue];
        return panel("Fault queue", faultTable(Hub.store.where("faultReports", (f) => visible(f) && test(f) && matches(f.title + " " + f.description, s.q) && (!s.priority || f.priority === s.priority))
          .sort((a, b) => PRIORITY.indexOf(b.priority) - PRIORITY.indexOf(a.priority))));
      })
    ];
  };
})();
