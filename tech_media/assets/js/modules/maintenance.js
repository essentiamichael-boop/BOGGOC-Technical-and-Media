/* Maintenance reporting and assigned-worker progress backed by Supabase. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, toast, empty, notice, rules, staff } = Hub.ui;
  const PRIORITY = ["Low", "Normal", "High", "Critical"];
  const STATUS = ["Reported", "Acknowledged", "In Progress", "Resolved"];
  const DAYS_TO_TARGET = { Critical: 1, High: 3, Normal: 7, Low: 14 };
  const SAFETY = "Electrical hazard: stop using unsafe equipment. Isolate it only if it is safe and you are authorised. Report it to the appropriate competent person. Do not attempt a repair unless you are competent and authorised.";
  const state = { q: "", priority: "", queue: "open" };
  const me = () => Hub.auth.userId;
  const addDays = n => { const d = new Date(Hub.store.today() + "T12:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const dbSeverity = value => ({ Low: "low", Normal: "medium", High: "high", Critical: "critical" })[value] || "medium";
  const canManage = fault => Hub.auth.isHead() || (!!fault.functionalAreaId && Hub.auth.manages(fault.functionalAreaId));
  const canUpdate = fault => canManage(fault) || fault.assignedTo === me();

  Hub.forms.fault = function (fault, preset) {
    if (fault) return toast("Existing fault reports are retained. Use the assignment and progress controls instead of editing the original report.", "bad");
    const f = Object.assign({ priority: "Normal", equipmentId: "", assignedTo: "" }, preset);
    const equipment = [["", "Not in the register"]].concat(Hub.store.all("equipment").map(e => [e.id, e.name]));
    const areas = options.areas("Choose functional area").filter(([id]) => !id || Hub.auth.isHead() || (Hub.auth.user && Hub.auth.user.functionalAreaIds.includes(id)));
    form("Report a fault", [
      { name: "title", label: "Issue title", value: f.title, required: true, wide: true },
      { name: "description", label: "Description", type: "textarea", value: f.description, required: true },
      { name: "equipmentId", label: "Affected equipment", type: "select", options: equipment, value: f.equipmentId },
      { name: "systemName", label: "Or affected system", value: f.systemName },
      { name: "functionalAreaId", label: "Functional area", type: "select", options: areas, value: f.functionalAreaId || "" },
      { name: "location", label: "Location", value: f.location, required: true },
      { name: "reportedAt", label: "Date and time reported", type: "datetime-local", value: (f.reportedAt || Hub.store.now()).slice(0, 16), required: true },
      { name: "priority", label: "Priority", type: "select", options: options.list(PRIORITY), value: f.priority },
      { name: "impact", label: "Operational impact", value: f.impact },
      { name: "electrical", label: "This is an electrical hazard or electrical system", type: "checkbox", value: !!f.electrical, wide: true }
    ], async v => {
      if (v.equipmentId && !Hub.store.get("equipment", v.equipmentId)) return { equipmentId: "That equipment record no longer exists." };
      if (v.reportedAt > Hub.store.now().slice(0, 16)) return { reportedAt: "The report time cannot be in the future." };
      const equipmentItem = v.equipmentId ? Hub.store.get("equipment", v.equipmentId) : null;
      const areaId = equipmentItem && equipmentItem.functionalAreaId || v.functionalAreaId || null;
      if (equipmentItem && v.functionalAreaId && equipmentItem.functionalAreaId && v.functionalAreaId !== equipmentItem.functionalAreaId) {
        return { functionalAreaId: "The selected area does not match the equipment's registered area." };
      }
      if (!equipmentItem && areaId && !Hub.auth.isHead() && !(Hub.auth.user && Hub.auth.user.functionalAreaIds.includes(areaId))) {
        return { functionalAreaId: "Choose an area you are approved to work in." };
      }
      const dueAt = addDays(DAYS_TO_TARGET[v.priority]);
      const remote = await Hub.repository.insert("maintenance_requests", {
        fault_title: v.title, fault_description: v.description, equipment_id: v.equipmentId || null,
        functional_area_id: areaId, reported_by: me(), severity: dbSeverity(v.priority),
        requires_electrical_authorisation: !!v.electrical, status: "reported",
        system_name: v.systemName || null, location: v.location, impact: v.impact || null,
        due_at: dueAt, created_at: new Date(v.reportedAt).toISOString()
      });
      Hub.store.applyRemote("insert", "faultReports", {
        id: remote.id, title: remote.fault_title, description: remote.fault_description || "",
        equipmentId: remote.equipment_id || "", systemName: remote.system_name || "", location: remote.location || "",
        functionalAreaId: remote.functional_area_id || "", reportedBy: remote.reported_by,
        reportedAt: remote.created_at, dueAt: remote.due_at || dueAt, priority: v.priority, impact: remote.impact || "",
        assignedTo: "", status: "Reported", electrical: !!remote.requires_electrical_authorisation,
        resolutionNotes: "", resolvedAt: "", updates: [], updatedAt: remote.created_at
      });
      toast(v.electrical ? "Fault reported. Keep unsafe equipment out of use." : "Fault report submitted", v.electrical ? "bad" : "");
      Hub.app.go("#/faults/" + remote.id);
    }, "Submit report");
  };

  function assign(fault) {
    if (!canManage(fault) || fault.status !== "Reported") return toast("This fault cannot be assigned by your role", "bad");
    form("Assign maintenance task", [
      { name: "assignedTo", label: "Assign to", type: "select", options: staff.choices({ areaId: fault.functionalAreaId, electrical: fault.electrical }, "", "Choose worker"), required: true }
    ], async v => {
      const problem = staff.problem(v.assignedTo, { areaId: fault.functionalAreaId, electrical: fault.electrical });
      if (problem) return { assignedTo: problem };
      await Hub.repository.call("assign_equipment_maintenance", { p_request_id: fault.id, p_worker_id: v.assignedTo });
      Hub.store.applyRemote("update", "faultReports", Object.assign({}, fault, {
        assignedTo: v.assignedTo, status: "Acknowledged", updatedAt: new Date().toISOString()
      }));
      toast("Maintenance task assigned");
    }, "Assign task");
  }

  function updateStatus(fault) {
    if (fault.assignedTo !== me()) return toast("Only the assigned worker can update this maintenance task", "bad");
    const next = fault.status === "Acknowledged" ? ["In Progress"] : fault.status === "In Progress" ? ["In Progress", "Resolved"] : [];
    if (!next.length) return toast("This maintenance task cannot be updated further", "bad");
    form("Update maintenance task", [
      { name: "status", label: "Status", type: "select", options: options.list(next), value: next[0] },
      { name: "resolutionNotes", label: "Work notes / resolution details", type: "textarea", value: fault.resolutionNotes, required: next.includes("Resolved") }
    ], async v => {
      if (v.status === "Resolved" && !v.resolutionNotes.trim()) return { resolutionNotes: "Record the resolution before completing the task." };
      const dbStatus = v.status.toLowerCase().replace(/ /g, "_");
      await Hub.repository.call("update_my_maintenance_task", {
        p_request_id: fault.id, p_status: dbStatus, p_repair_notes: v.resolutionNotes || null
      });
      Hub.store.applyRemote("update", "faultReports", Object.assign({}, fault, {
        status: v.status, resolutionNotes: v.resolutionNotes || "", resolvedAt: v.status === "Resolved" ? new Date().toISOString() : "",
        updatedAt: new Date().toISOString()
      }));
      toast("Maintenance task updated");
    }, "Save update");
  }

  const faultTable = faults => table([
    ["Issue", fault => link(fault.title, "#/faults/" + fault.id)],
    ["Equipment / system", fault => (fault.equipmentId ? names.equipment(fault.equipmentId) : fault.systemName || "Not linked")],
    ["Priority", fault => badge(fault.priority)],
    ["Assigned", fault => h("div", null, names.user(fault.assignedTo), rules.faultReview(fault).length ? h("div", null, badge("Needs review", "bad")) : null)],
    ["Status", fault => h("div", { class: "actions" }, badge(fault.status), rules.isOverdueFault(fault) && badge("Overdue"))],
    ["Last update", fault => fmt.dateTime(fault.updatedAt)]
  ], faults, "No faults here.");

  Hub.faults = { table: faultTable };

  function detail(fault) {
    const manager = canManage(fault);
    const assigned = fault.assignedTo === me();
    return [
      h("p", null, link("Back to all faults", "#/faults")),
      pageHead(fault.title, "Reported " + fmt.dateTime(fault.reportedAt), [
        badge(fault.priority + " priority", fault.priority === "Critical" ? "bad" : fault.priority === "High" ? "warn" : ""),
        badge(fault.status),
        rules.isOverdueFault(fault) && badge("Overdue"),
        manager && fault.status === "Reported" && button("Assign worker", () => assign(fault), { kind: "primary" }),
        assigned && ["Acknowledged", "In Progress"].includes(fault.status) && button("Update task", () => updateStatus(fault), { kind: "primary" })
      ]),
      fault.electrical && notice(SAFETY, "danger"),
      rules.faultReview(fault).length > 0 && notice(`Needs review. ${rules.faultReview(fault).join("; ")}. A Department Head or authorised supervisor must reassign or escalate this fault.`, "danger"),
      h("div", { class: "grid2" },
        panel("Report", facts([
          ["Description", fault.description], ["Equipment", fault.equipmentId ? link(names.equipment(fault.equipmentId), "#/equipment/" + fault.equipmentId) : "Not linked"],
          ["System", fault.systemName], ["Location", fault.location], ["Functional area", names.area(fault.functionalAreaId)],
          ["Reporter", names.user(fault.reportedBy)], ["Impact", fault.impact], ["Assigned to", names.user(fault.assignedTo)],
          ["Target date", fmt.date(fault.dueAt)], ["Resolution notes", fault.resolutionNotes],
          ["Resolved", fault.resolvedAt ? fmt.dateTime(fault.resolvedAt) : ""]
        ])),
        panel("Maintenance progress", fault.resolutionNotes || "No progress notes have been recorded.")
      )
    ];
  }

  Hub.screens.faults = function ([id]) {
    const worker = Hub.auth.role === "worker";
    const visible = fault => !worker || fault.reportedBy === me() || fault.assignedTo === me();
    if (id) {
      const fault = Hub.store.get("faultReports", id);
      return fault && visible(fault) ? detail(fault) : empty("That fault is not available to this role.", link("Back to faults", "#/faults", "primary"));
    }
    return [
      pageHead("Maintenance & Faults", worker ? "Faults you reported or maintenance tasks assigned to you." : "Track faults from report to assigned maintenance and resolution.",
        [button("Report a fault", () => Hub.forms.fault(), { kind: "primary", icon: "plus" })]),
      notice(SAFETY, "danger"),
      filtered([
        { key: "queue", label: "Queue", type: "select", options: [["open", "Open issues"], ["overdue", "Overdue"], ["done", "Resolved"], ["all", "All records"]] },
        { key: "q", label: "Search" },
        { key: "priority", label: "Priority", type: "select", options: options.list(PRIORITY, "All priorities") }
      ], state, s => {
        const test = { open: rules.isOpenFault, overdue: rules.isOverdueFault, done: fault => !rules.isOpenFault(fault), all: () => true }[s.queue];
        return panel("Fault queue", faultTable(Hub.store.where("faultReports", fault => visible(fault) && test(fault) &&
          matches(fault.title + " " + fault.description, s.q) && (!s.priority || fault.priority === s.priority))
          .sort((a, b) => PRIORITY.indexOf(b.priority) - PRIORITY.indexOf(a.priority))));
      })
    ];
  };
})();