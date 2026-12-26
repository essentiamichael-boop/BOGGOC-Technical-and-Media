/* Equipment register and movements. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, toast, empty, notice, staff } = Hub.ui;
  const CONDITIONS = ["Excellent", "Good", "Fair", "Poor", "Damaged", "Unknown"];
  const OPERATIONAL = ["Working", "Needs Attention", "Faulty", "Under Repair", "Retired", "Unknown"];
  const state = { q: "", category: "", status: "", condition: "" };
  const me = () => Hub.auth.userId;
  const history = (id, text) => Hub.store.log(me(), "saved", "equipment", id, text);
  const out = (id) => Hub.store.where("equipmentMovements", (m) => m.equipmentId === id && !m.returnedAt).reduce((n, m) => n + Number(m.quantity), 0);

  Hub.forms.equipment = function (item) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can add or edit equipment", "bad");
    const e = item || { quantity: "", condition: "Unknown", operationalStatus: "Unknown", category: Hub.store.settings.categories[0] };
    form(item ? "Edit equipment" : "Add equipment", [
      { name: "name", label: "Equipment name", value: e.name, required: true, wide: true },
      { name: "category", label: "Category", type: "select", options: options.list(Hub.store.settings.categories), value: e.category },
      { name: "newCategory", label: "Or add a new category" },
      { name: "brandModel", label: "Brand / model (optional)", value: e.brandModel },
      { name: "serialNumber", label: "Serial / asset number (optional)", value: e.serialNumber },
      { name: "quantity", label: "Quantity", type: "number", min: 0, value: e.quantity, required: true },
      { name: "location", label: "Storage location", value: e.location },
      { name: "condition", label: "Condition", type: "select", options: options.list(CONDITIONS), value: e.condition },
      { name: "operationalStatus", label: "Operational status", type: "select", options: options.list(OPERATIONAL), value: e.operationalStatus },
      { name: "custodianId", label: "Custodian", type: "select", options: options.users("Unassigned"), value: e.custodianId || "" },
      { name: "acquiredAt", label: "Date acquired (optional)", type: "date", value: e.acquiredAt },
      { name: "lastInspectionAt", label: "Last inspection date", type: "date", value: e.lastInspectionAt },
      { name: "notes", label: "Notes", type: "textarea", value: e.notes }
    ], (v) => {
      v.quantity = Number(v.quantity);
      if (item && !Hub.store.get("equipment", item.id)) return { name: "This equipment record no longer exists." };
      if (v.custodianId && v.custodianId !== (item || {}).custodianId && !staff.active(v.custodianId)) return { custodianId: "Choose an active worker." };
      if (item && v.quantity < out(item.id)) return { quantity: `${out(item.id)} are currently issued out. Record their return first.` };
      if (v.newCategory) {
        v.category = v.newCategory;
        if (!Hub.store.settings.categories.includes(v.category)) Hub.store.saveSettings({ categories: Hub.store.settings.categories.concat(v.category) });
      }
      delete v.newCategory;
      const saved = item ? Hub.store.update("equipment", item.id, v) : Hub.store.insert("equipment", "eq", v);
      history(saved.id, `${item ? "Updated" : "Added"} equipment “${saved.name}” (${saved.operationalStatus}, ${saved.condition})`);
      toast("Equipment saved");
    }, "Save equipment");
  };

  function issue(e) {
    const available = e.quantity - out(e.id);
    form("Issue " + e.name, [
      { name: "quantity", label: `Quantity (${available} available)`, type: "number", min: 1, value: 1, required: true },
      { name: "issuedTo", label: "Issued to", required: true },
      { name: "issuedBy", label: "Issued by", value: (Hub.auth.user || {}).fullName, required: true },
      { name: "issuedAt", label: "Date and time out", type: "datetime-local", value: Hub.store.now().slice(0, 16), required: true },
      { name: "expectedReturnAt", label: "Expected return", type: "datetime-local", required: true }
    ], (v) => {
      v.quantity = Number(v.quantity);
      if (!Hub.auth.isLeader() || !Hub.store.get("equipment", e.id)) return { issuedTo: "This item cannot be issued by this role, or no longer exists." };
      if (v.quantity > available) return { quantity: `Only ${available} available.` };
      if (v.expectedReturnAt <= v.issuedAt) return { expectedReturnAt: "Return must be after the time out." };
      Hub.store.insert("equipmentMovements", "move", Object.assign({ equipmentId: e.id, returnedAt: "", conditionOnReturn: "" }, v));
      history(e.id, `Issued ${v.quantity} × “${e.name}” to ${v.issuedTo}`);
      toast("Movement recorded");
    }, "Record issue");
  }

  function giveBack(e, m) {
    form("Return " + e.name, [
      { name: "returnedAt", label: "Actual return", type: "datetime-local", value: Hub.store.now().slice(0, 16), required: true },
      { name: "conditionOnReturn", label: "Condition on return", type: "select", options: options.list(CONDITIONS), value: e.condition }
    ], (v) => {
      if (v.returnedAt < m.issuedAt) return { returnedAt: "Return cannot be before the time out." };
      Hub.store.update("equipmentMovements", m.id, v);
      history(e.id, `“${e.name}” returned by ${m.issuedTo}, condition ${v.conditionOnReturn}`);
      toast("Return recorded");
    }, "Record return");
  }

  function detail(e) {
    const leader = Hub.auth.isLeader();
    const moves = Hub.store.where("equipmentMovements", (m) => m.equipmentId === e.id);
    const faults = Hub.store.where("faultReports", (f) => f.equipmentId === e.id);
    const log = Hub.store.where("activityLog", (a) => a.entityType === "equipment" && a.entityId === e.id);
    return [
      h("p", null, link("Back to the register", "#/equipment")),
      pageHead(e.name, e.category, [badge(e.operationalStatus),
        button("Report a Fault", () => Hub.forms.fault(null, { equipmentId: e.id }), { icon: "faults" }),
        Hub.auth.isHead() && button("Edit equipment", () => Hub.forms.equipment(e), { kind: "primary" })]),
      h("div", { class: "grid2" },
        panel("Details", facts([["Brand / model", e.brandModel], ["Serial / asset number", e.serialNumber], ["Quantity", e.quantity], ["Issued out", out(e.id)], ["Condition", e.condition], ["Storage location", e.location],
          ["Custodian", names.user(e.custodianId)], ["Date acquired", e.acquiredAt ? fmt.date(e.acquiredAt) : ""], ["Last inspection", e.lastInspectionAt ? fmt.date(e.lastInspectionAt) : ""], ["Notes", e.notes]])),
        panel("Fault history", list(faults.map((f) => [h("div", { class: "main" }, link(f.title, "#/faults/" + f.id), h("div", { class: "meta" }, fmt.dateTime(f.reportedAt))), badge(f.status)]), "No faults recorded."))),
      panel("Movements", table([
        ["Quantity", (m) => m.quantity], ["Issued to", (m) => m.issuedTo], ["Issued by", (m) => m.issuedBy], ["Out", (m) => fmt.dateTime(m.issuedAt)], ["Expected", (m) => fmt.dateTime(m.expectedReturnAt)],
        ["Returned", (m) => (m.returnedAt ? `${fmt.dateTime(m.returnedAt)}, ${m.conditionOnReturn}` : h("div", { class: "actions" }, badge(m.expectedReturnAt < Hub.store.now() ? "Overdue" : "Out"), leader && button("Record return", () => giveBack(e, m), { kind: "small" })))]
      ], moves, "No movements recorded."), leader && button("Issue item", () => issue(e), { kind: "small primary", disabled: e.quantity - out(e.id) < 1 || e.operationalStatus === "Retired", title: e.quantity - out(e.id) < 1 ? "None available to issue" : e.operationalStatus === "Retired" ? "Retired items cannot be issued" : null })),
      panel("Record history", list(log.map((a) => [h("div", { class: "main" }, `${names.user(a.actorId)}: ${a.summary}`), h("span", { class: "small muted" }, fmt.dateTime(a.timestamp))]), "No changes since the sample data was loaded."))
    ];
  }

  Hub.screens.equipment = function ([id]) {
    if (id) {
      const e = Hub.store.get("equipment", id);
      return e ? detail(e) : empty("That item was not found.", link("Back to the register", "#/equipment", "primary"));
    }
    return [
      pageHead("Equipment", "Register, condition, location and custody.", [Hub.auth.isHead() && button("Add Equipment", () => Hub.forms.equipment(), { kind: "primary", icon: "plus" })]),
      notice("These are sample records. No physical inventory has been taken.", "", "equipment"),
      filtered([
        { key: "q", label: "Search name, serial or location" },
        { key: "category", label: "Category", type: "select", options: options.list(Hub.store.settings.categories, "All categories") },
        { key: "status", label: "Operational status", type: "select", options: options.list(OPERATIONAL, "All statuses") },
        { key: "condition", label: "Condition", type: "select", options: options.list(CONDITIONS, "All conditions") }
      ], state, (f) => panel("Register", table([
        ["Item", (e) => link(e.name, "#/equipment/" + e.id)], ["Category", (e) => e.category], ["Qty", (e) => e.quantity], ["Location", (e) => e.location || "Not set"],
        ["Custodian", (e) => names.user(e.custodianId)], ["Condition", (e) => badge(e.condition)], ["Status", (e) => badge(e.operationalStatus)]
      ], Hub.store.where("equipment", (e) => matches([e.name, e.serialNumber, e.location, e.brandModel].join(" "), f.q) && (!f.category || e.category === f.category) && (!f.status || e.operationalStatus === f.status) && (!f.condition || e.condition === f.condition)), "No equipment matches. Add an item or clear the filters.")))
    ];
  };
})();
