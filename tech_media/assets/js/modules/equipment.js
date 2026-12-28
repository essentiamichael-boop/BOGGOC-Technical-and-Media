/* Equipment inventory and approval-based movements backed by Supabase. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, confirm, toast, empty, notice, staff } = Hub.ui;
  const CONDITIONS = ["Excellent", "Good", "Fair", "Poor", "Damaged", "Unknown"];
  const OPERATIONAL = ["Available", "In Use", "Under Maintenance", "Missing", "Retired"];
  const state = { q: "", category: "", status: "", condition: "" };
  const me = () => Hub.auth.userId;
  const dbValue = value => String(value || "").toLowerCase().replace(/ /g, "_");
  const movements = id => Hub.store.where("equipmentMovements", m => m.equipmentId === id);
  const returnedFor = movementId => movementsForReturn(movementId).reduce((n, m) => n + Number(m.quantity || 1), 0);
  const movementsForReturn = movementId => Hub.store.where("equipmentMovements", m => m.relatedMovementId === movementId && m.movementType === "Return" && ["Pending", "Approved", "Completed"].includes(m.status));
  const out = id => {
    const issued = movements(id).filter(m => m.movementType === "Issue" && m.status === "Completed").reduce((n, m) => n + Number(m.quantity || 1), 0);
    const returned = movements(id).filter(m => m.movementType === "Return" && m.status === "Completed").reduce((n, m) => n + Number(m.quantity || 1), 0);
    return Math.max(0, issued - returned);
  };
  const reserved = id => {
    const issued = movements(id).filter(m => m.movementType === "Issue" && ["Pending", "Approved", "Completed"].includes(m.status)).reduce((n, m) => n + Number(m.quantity || 1), 0);
    const returned = movements(id).filter(m => m.movementType === "Return" && m.status === "Completed").reduce((n, m) => n + Number(m.quantity || 1), 0);
    return Math.max(0, issued - returned);
  };
  const manager = e => Hub.auth.isHead() || (!!e.functionalAreaId && Hub.auth.manages(e.functionalAreaId));

  function movementFromDb(row) {
    return {
      id: row.id, equipmentId: row.equipment_id, movementType: String(row.movement_type || "").replace(/^./, x => x.toUpperCase()),
      quantity: row.quantity || 1, assignedTo: row.assigned_to || "", issuedTo: row.assigned_to || "",
      issuedBy: row.requested_by || "", issuedAt: row.created_at || "", expectedReturnAt: row.expected_return_at ? new Date(new Date(row.expected_return_at).getTime() - new Date(row.expected_return_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
      returnedAt: row.movement_type === "return" && row.status === "completed" ? row.completed_at || "" : "",
      conditionOnReturn: row.condition_on_return || "", status: String(row.status || "").replace(/^./, x => x.toUpperCase()),
      relatedMovementId: row.related_movement_id || "", sourceAreaId: row.source_area_id || "", destinationAreaId: row.destination_area_id || ""
    };
  }

  Hub.forms.equipment = function (item) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can add or edit equipment", "bad");
    const e = item || { quantity: 1, condition: "Unknown", operationalStatus: "Available", category: "Other" };
    form(item ? "Edit equipment" : "Add equipment", [
      { name: "name", label: "Equipment name", value: e.name, required: true, wide: true },
      { name: "category", label: "Category", value: e.category, required: true },
      { name: "assetCode", label: "Asset code", value: e.assetCode },
      { name: "brand", label: "Brand", value: e.brand },
      { name: "model", label: "Model", value: e.model },
      { name: "serialNumber", label: "Serial number", value: e.serialNumber },
      { name: "quantity", label: "Quantity", type: "number", min: 1, value: e.quantity || 1, required: true },
      { name: "functionalAreaId", label: "Assigned functional area", type: "select", options: options.areas("Department-wide / unassigned"), value: e.functionalAreaId || "" },
      { name: "location", label: "Storage location", value: e.location },
      { name: "condition", label: "Condition", type: "select", options: options.list(CONDITIONS), value: e.condition },
      { name: "operationalStatus", label: "Availability", type: "select", options: options.list(OPERATIONAL.filter(status => status !== "In Use")), value: e.operationalStatus },
      { name: "custodianId", label: "Custodian", type: "select", options: options.users("Unassigned"), value: e.custodianId || "" },
      { name: "acquiredAt", label: "Date acquired (optional)", type: "date", value: e.acquiredAt },
      { name: "lastInspectionAt", label: "Last inspection date", type: "date", value: e.lastInspectionAt },
      { name: "notes", label: "Notes", type: "textarea", value: e.notes }
    ], async v => {
      v.quantity = Number(v.quantity);
      if (item && !Hub.store.get("equipment", item.id)) return { name: "This equipment record no longer exists." };
      if (v.custodianId && !staff.active(v.custodianId)) return { custodianId: "Choose an active worker." };
      if (item && v.quantity < reserved(item.id)) return { quantity: `${reserved(item.id)} units are currently reserved or issued. Record their return first.` };
      if (item && reserved(item.id) > 0 && v.operationalStatus !== "In Use") return { operationalStatus: "Complete all outstanding returns before changing availability." };
      if (item && reserved(item.id) === 0 && v.operationalStatus === "In Use") return { operationalStatus: "Use the issue workflow to place equipment in use." };
      if (item && reserved(item.id) > 0 && v.functionalAreaId !== item.functionalAreaId) return { functionalAreaId: "Complete all outstanding returns before transferring this equipment to another area." };
      if (item && reserved(item.id) > 0 && v.custodianId !== item.custodianId) return { custodianId: "Record the equipment return before changing its custodian." };
      const payload = {
        name: v.name, category: v.category, asset_code: v.assetCode || null,
        brand: v.brand || null, model: v.model || null, serial_number: v.serialNumber || null,
        quantity: v.quantity, functional_area_id: v.functionalAreaId || null,
        current_location: v.location || null, condition: dbValue(v.condition),
        availability: dbValue(v.operationalStatus), custodian_id: v.custodianId || null,
        purchase_date: v.acquiredAt || null, last_inspection_date: v.lastInspectionAt || null,
        notes: v.notes || null
      };
      let remote;
      if (item) remote = await Hub.repository.update("equipment", item.id, payload);
      else remote = await Hub.repository.insert("equipment", Object.assign({}, payload, { created_by: me() }));
      const local = Object.assign({}, e, v, { id: remote.id, brandModel: [v.brand, v.model].filter(Boolean).join(" ") });
      Hub.store.applyRemote(item ? "update" : "insert", "equipment", local);
      toast("Equipment saved");
    }, "Save equipment");
  };

  function issue(e) {
    const available = Math.max(0, e.quantity - reserved(e.id));
    if (!manager(e) || !e.functionalAreaId) return toast("Assign this equipment to a functional area before issuing it.", "bad");
    form("Issue " + e.name, [
      { name: "quantity", label: `Quantity (${available} available)`, type: "number", min: 1, max: available, value: 1, required: true },
      { name: "assignedTo", label: "Issue to", type: "select", options: staff.choices({ areaId: e.functionalAreaId }, "", "Choose worker"), required: true },
      { name: "expectedReturnAt", label: "Expected return", type: "datetime-local", required: true },
      { name: "notes", label: "Issue note", type: "textarea" }
    ], async v => {
      v.quantity = Number(v.quantity);
      if (v.quantity > available) return { quantity: `Only ${available} available.` };
      const problem = staff.problem(v.assignedTo, { areaId: e.functionalAreaId });
      if (problem) return { assignedTo: problem };
      if (v.expectedReturnAt <= Hub.store.now().slice(0, 16)) return { expectedReturnAt: "Choose a future return time." };
      const remote = await Hub.repository.insert("equipment_movements", {
        equipment_id: e.id, movement_type: "issue", quantity: v.quantity,
        source_area_id: e.functionalAreaId, destination_area_id: null,
        assigned_to: v.assignedTo, requested_by: me(), status: "pending",
        expected_return_at: new Date(v.expectedReturnAt).toISOString(), notes: v.notes || null
      });
      Hub.store.applyRemote("insert", "equipmentMovements", movementFromDb(remote));
      toast("Issue request submitted for approval");
    }, "Request issue");
  }

  async function approve(movement) {
    await Hub.repository.call("approve_equipment_movement", { p_movement_id: movement.id });
    Hub.store.applyRemote("update", "equipmentMovements", Object.assign({}, movement, { status: "Approved" }));
    toast("Movement approved");
    Hub.app.refresh();
  }

  async function confirmReceipt(movement) {
    await Hub.repository.call("complete_equipment_movement", { p_movement_id: movement.id });
    Hub.store.applyRemote("update", "equipmentMovements", Object.assign({}, movement, { status: "Completed" }));
    const item = Hub.store.get("equipment", movement.equipmentId);
    if (item) Hub.store.applyRemote("update", "equipment", Object.assign({}, item, {
      operationalStatus: out(item.id) > 0 ? "In Use" : "Available",
      custodianId: movement.assignedTo
    }));
    toast("Receipt confirmed");
    Hub.app.refresh();
  }

  async function confirmReturn(movement) {
    await Hub.repository.call("complete_equipment_movement", { p_movement_id: movement.id });
    Hub.store.applyRemote("update", "equipmentMovements", Object.assign({}, movement, {
      status: "Completed", returnedAt: new Date().toISOString()
    }));
    const item = Hub.store.get("equipment", movement.equipmentId);
    if (item) Hub.store.applyRemote("update", "equipment", Object.assign({}, item, {
      operationalStatus: out(item.id) > 0 ? "In Use" : "Available",
      custodianId: out(item.id) > 0 ? item.custodianId : "",
      condition: movement.conditionOnReturn ? movement.conditionOnReturn.replace(/^./, x => x.toUpperCase()) : item.condition
    }));
    toast("Return confirmed");
    Hub.app.refresh();
  }

  function giveBack(e, movement) {
    const outstanding = Math.max(0, Number(movement.quantity || 1) - returnedFor(movement.id));
    form("Return " + e.name, [
      { name: "quantity", label: `Quantity to return (${outstanding} outstanding)`, type: "number", min: 1, max: outstanding, value: outstanding, required: true },
      { name: "conditionOnReturn", label: "Condition on return", type: "select", options: options.list(CONDITIONS), value: e.condition },
      { name: "notes", label: "Return note", type: "textarea" }
    ], async v => {
      v.quantity = Number(v.quantity);
      if (v.quantity < 1 || v.quantity > outstanding) return { quantity: "Choose a quantity within the outstanding amount." };
      const remote = await Hub.repository.insert("equipment_movements", {
        equipment_id: e.id, movement_type: "return", quantity: v.quantity,
        source_area_id: null, destination_area_id: e.functionalAreaId,
        assigned_to: movement.assignedTo, requested_by: me(), status: "pending",
        related_movement_id: movement.id, condition_on_return: dbValue(v.conditionOnReturn),
        notes: v.notes || null
      });
      const pending = movementFromDb(remote);
      Hub.store.applyRemote("insert", "equipmentMovements", pending);
      await Hub.repository.call("approve_equipment_movement", { p_movement_id: remote.id });
      Hub.store.applyRemote("update", "equipmentMovements", Object.assign({}, pending, { status: "Approved" }));
      await Hub.repository.call("complete_equipment_movement", { p_movement_id: remote.id });
      Hub.store.applyRemote("update", "equipmentMovements", Object.assign({}, pending, { status: "Completed", returnedAt: new Date().toISOString() }));
      const item = Hub.store.get("equipment", e.id);
      if (item) Hub.store.applyRemote("update", "equipment", Object.assign({}, item, {
        operationalStatus: out(item.id) > 0 ? "In Use" : "Available",
        custodianId: out(item.id) > 0 ? item.custodianId : "",
        condition: v.conditionOnReturn
      }));
      toast("Return recorded");
    }, "Confirm return");
  }

  function detail(e) {
    const leader = manager(e);
    const moves = movements(e.id);
    const faults = Hub.store.where("faultReports", f => f.equipmentId === e.id);
    const moveRows = moves;
    return [
      h("p", null, link("Back to the register", "#/equipment")),
      pageHead(e.name, e.category, [badge(e.operationalStatus),
        button("Report a fault", () => Hub.forms.fault(null, { equipmentId: e.id, functionalAreaId: e.functionalAreaId }), { icon: "faults" }),
        Hub.auth.isHead() && button("Edit equipment", () => Hub.forms.equipment(e), { kind: "primary" })]),
      h("div", { class: "grid2" },
        panel("Details", facts([
          ["Asset code", e.assetCode], ["Brand / model", e.brandModel], ["Serial number", e.serialNumber],
          ["Quantity", e.quantity], ["Issued out", out(e.id)], ["Reserved", reserved(e.id)],
          ["Functional area", names.area(e.functionalAreaId)], ["Condition", e.condition],
          ["Storage location", e.location], ["Custodian", names.user(e.custodianId)],
          ["Date acquired", e.acquiredAt ? fmt.date(e.acquiredAt) : ""],
          ["Last inspection", e.lastInspectionAt ? fmt.date(e.lastInspectionAt) : ""], ["Notes", e.notes]
        ])),
        panel("Fault history", list(faults.map(fault => [
          h("div", { class: "main" }, link(fault.title, "#/faults/" + fault.id), h("div", { class: "meta" }, fmt.dateTime(fault.reportedAt))),
          badge(fault.status)
        ]), "No faults recorded."))),
      panel("Movements", table([
        ["Quantity", m => m.quantity],
        ["Movement", m => m.movementType],
        ["Issued to", m => names.user(m.assignedTo)],
        ["Requested by", m => names.user(m.issuedBy)],
        ["Expected return", m => m.expectedReturnAt ? fmt.dateTime(m.expectedReturnAt) : "—"],
        ["Returned", m => {
          const returned = moves.filter(r => r.movementType === "Return" && r.relatedMovementId === m.id && r.status === "Completed");
          const qty = returned.reduce((n, r) => n + Number(r.quantity || 1), 0);
          return m.movementType === "Issue" && qty ? `${qty} returned` : "—";
        }],
        ["Status / action", m => h("div", { class: "actions" },
          badge(m.status),
          m.status === "Pending" && leader && button("Approve", () => approve(m).catch(error => toast(error.message || "Approval failed", "bad")), { kind: "small primary" }),
          m.status === "Approved" && m.movementType === "Issue" && m.assignedTo === me() && button("Confirm receipt", () => confirmReceipt(m).catch(error => toast(error.message || "Receipt failed", "bad")), { kind: "small primary" }),
          m.status === "Approved" && m.movementType === "Return" && leader && button("Confirm return", () => confirmReturn(m).catch(error => toast(error.message || "Return failed", "bad")), { kind: "small primary" }),
          m.status === "Completed" && m.movementType === "Issue" && leader &&
            returnedFor(m.id) < m.quantity && button("Record return", () => giveBack(e, m), { kind: "small" })
        )]
      ], moveRows, "No movements recorded."),
      leader && button("Request issue", () => issue(e), {
        kind: "small primary", disabled: !e.functionalAreaId || e.quantity - reserved(e.id) < 1 || ["Retired", "Missing", "Under Maintenance"].includes(e.operationalStatus),
        title: !e.functionalAreaId ? "Assign a functional area first" : e.quantity - reserved(e.id) < 1 ? "No units available" : null
      })),
    ];
  }

  Hub.screens.equipment = function ([id]) {
    if (id) {
      const e = Hub.store.get("equipment", id);
      return e ? detail(e) : empty("That item was not found.", link("Back to the register", "#/equipment", "primary"));
    }
    const categories = Array.from(new Set(Hub.store.all("equipment").map(e => e.category).filter(Boolean))).sort();
    return [
      pageHead("Equipment", "Register, condition, location and custody.",
        [Hub.auth.isHead() && button("Add equipment", () => Hub.forms.equipment(), { kind: "primary", icon: "plus" })]),
      filtered([
        { key: "q", label: "Search name, serial or location" },
        { key: "category", label: "Category", type: "select", options: options.list(categories, "All categories") },
        { key: "status", label: "Availability", type: "select", options: options.list(OPERATIONAL, "All statuses") },
        { key: "condition", label: "Condition", type: "select", options: options.list(CONDITIONS, "All conditions") }
      ], state, f => panel("Register", table([
        ["Item", e => link(e.name, "#/equipment/" + e.id)],
        ["Category", e => e.category], ["Qty", e => e.quantity],
        ["Area", e => names.area(e.functionalAreaId)], ["Location", e => e.location || "Not set"],
        ["Custodian", e => names.user(e.custodianId)], ["Condition", e => badge(e.condition)],
        ["Availability", e => badge(e.operationalStatus)]
      ], Hub.store.where("equipment", e => matches([e.name, e.serialNumber, e.assetCode, e.location, e.brandModel].join(" "), f.q) &&
        (!f.category || e.category === f.category) && (!f.status || e.operationalStatus === f.status) &&
        (!f.condition || e.condition === f.condition)), "No equipment matches.")))
    ];
  };
})();