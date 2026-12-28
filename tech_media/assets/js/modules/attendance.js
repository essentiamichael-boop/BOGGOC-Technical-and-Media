/* Service attendance backed by attendance_sessions and guarded attendance RPCs. */
(function () {
  const { h, badge, button, fmt, names, options, select, panel, pageHead, table, filtered, form, toast, empty, notice, rules } = Hub.ui;
  const STATUS = ["Not Recorded", "Present", "Late", "Excused", "Absent"];
  const RECORDABLE = [["present", "Present"], ["late", "Late"], ["excused", "Excused"], ["absent", "Absent"]];
  const ATT_OPTIONS = [["", "Choose status"]].concat(RECORDABLE);
  const state = { from: "", to: "" };
  const me = () => Hub.auth.userId;

  const events = () => Hub.store.all("attendanceSessions")
    .filter(session => Hub.auth.isHead() || (session.functionalAreaId && Hub.auth.manages(session.functionalAreaId)) ||
      (Hub.auth.role === "worker" && session.serviceId && rules.scheduledIds(session.serviceId).includes(me()) && (!session.functionalAreaId || (Hub.auth.user && Hub.auth.user.functionalAreaIds.includes(session.functionalAreaId)))) || recordFor(session.id, me()))
    .map(session => ({
      id: session.id, serviceId: session.serviceId, functionalAreaId: session.functionalAreaId,
      date: session.date, label: `${session.title}, ${fmt.date(session.date)}${session.functionalAreaId ? " — " + names.area(session.functionalAreaId) : " — Department-wide"}`
    })).sort((a, b) => b.date.localeCompare(a.date));

  const recordFor = (eventId, workerId) => Hub.store.all("attendance").find(a => a.eventId === eventId && a.workerId === workerId);
  const canManageSession = session => Hub.auth.isHead() || (!!session.functionalAreaId && Hub.auth.manages(session.functionalAreaId));
  const canRecord = (worker, session) => Hub.auth.isHead() ||
    (!!session.functionalAreaId && Hub.auth.manages(session.functionalAreaId) && worker.functionalAreaIds.includes(session.functionalAreaId));

  async function save(eventId, workerId, patch) {
    const session = Hub.store.get("attendanceSessions", eventId);
    if (!session || session.status !== "Open") throw new Error("This attendance session is not open.");
    const record = recordFor(eventId, workerId);
    const status = patch.status || (record && record.status ? record.status.toLowerCase() : "");
    if (!status || status === "not recorded") throw new Error("Choose an attendance status first.");
    await Hub.repository.call("mark_worker_attendance", {
      p_session_id: eventId, p_worker_id: workerId, p_attendance_status: status,
      p_notes: patch.note === undefined ? record && record.note || null : patch.note || null
    });
    const saved = Object.assign({}, record || {}, {
      id: record ? record.id : "att_" + eventId + "_" + workerId,
      eventId, workerId, status: status[0].toUpperCase() + status.slice(1),
      recordedBy: me(), recordedAt: new Date().toISOString(),
      note: patch.note === undefined ? record && record.note || "" : patch.note
    });
    Hub.store.applyRemote(record ? "update" : "insert", "attendance", saved);
    toast("Attendance saved");
    Hub.app.refresh();
  }

  function createSession() {
    const services = Hub.store.all("services").map(s => [s.id, `${s.title}, ${fmt.date(s.date)}`]);
    const areas = options.areas(Hub.auth.isHead() ? "Department-wide" : "").filter(([id]) => id && Hub.auth.manages(id));
    form("Create attendance session", [
      { name: "serviceId", label: "Service", type: "select", options: services, required: true, wide: true },
      { name: "functionalAreaId", label: "Functional area", type: "select",
        options: Hub.auth.isHead() ? [["", "Department-wide"]].concat(areas) : areas,
        value: Hub.auth.isHead() ? "" : (areas[0] || [""])[0], required: !Hub.auth.isHead() }
    ], async (v) => {
      const service = Hub.store.get("services", v.serviceId);
      if (!service) return { serviceId: "Choose an available service." };
      if (v.functionalAreaId && !Hub.auth.manages(v.functionalAreaId)) return { functionalAreaId: "Choose an area you manage." };
      const remote = await Hub.repository.insert("attendance_sessions", {
        title: service.title, session_type: "service", service_id: service.id,
        functional_area_id: v.functionalAreaId || null, session_date: service.date,
        start_time: service.startTime || null, end_time: service.endTime || null,
        status: "open", notes: null, created_by: me()
      });
      Hub.store.applyRemote("insert", "attendanceSessions", {
        id: remote.id, serviceId: remote.service_id, title: remote.title,
        sessionType: remote.session_type, functionalAreaId: remote.functional_area_id || "",
        date: remote.session_date, startTime: remote.start_time || "", endTime: remote.end_time || "", status: "Open"
      });
      toast("Attendance session created");
      Hub.app.go("#/attendance/" + remote.id);
    }, "Create session");
  }

  function sheet(session, workers, emptyText) {
    return table([
      ["Worker", worker => worker.fullName],
      ["Attendance", worker => {
        const record = recordFor(session.id, worker.id);
        const value = record ? record.status : "Not Recorded";
        if (!canRecord(worker, session) || session.status !== "Open") return badge(value);
        const control = select(ATT_OPTIONS, value.toLowerCase() === "not recorded" ? "" : value.toLowerCase(),
          { id: "att-" + worker.id, "aria-label": "Attendance for " + worker.fullName });
        control.addEventListener("change", () => {
          const next = control.value;
          control.value = value.toLowerCase() === "not recorded" ? "" : value.toLowerCase();
          save(session.id, worker.id, { status: next }).catch(error => toast(error.message || "Attendance save failed", "bad"));
        });
        return control;
      }],
      ["Note", worker => {
        const record = recordFor(session.id, worker.id);
        return h("div", null, record && record.note ? h("div", { class: "small" }, record.note) : null,
          canRecord(worker, session) && session.status === "Open" && record ? button("Note", () => form("Attendance note", [
            { name: "note", label: "Note", type: "textarea", value: record.note }
          ], async v => { await save(session.id, worker.id, { note: v.note }); }), { kind: "small" }) : null);
      }],
      ["Recorded", worker => {
        const record = recordFor(session.id, worker.id);
        return record ? `${names.user(record.recordedBy)}, ${fmt.dateTime(record.recordedAt)}` : "Not yet";
      }]
    ], workers, emptyText);
  }

  function summary() {
    return filtered([
      { key: "from", label: "From date", type: "date" },
      { key: "to", label: "To date", type: "date" }
    ], state, f => {
      const visible = events().filter(e => (!f.from || e.date >= f.from) && (!f.to || e.date <= f.to));
      const ids = new Set(visible.map(e => e.id));
      const workers = Hub.auth.role === "worker" ? [Hub.auth.user].filter(Boolean)
        : Hub.store.where("users", w => w.active && (Hub.auth.isHead() || w.functionalAreaIds.some(id => Hub.auth.manages(id))));
      const count = (worker, status) => Hub.store.where("attendance", a => a.workerId === worker.id && a.status === status && ids.has(a.eventId)).length;
      return panel("Summary for the period", [
        table([["Worker", w => w.fullName]].concat(STATUS.slice(1).map(s => [s, w => count(w, s)])), workers, "No workers to summarise."),
        h("p", { class: "small muted" }, "Attendance on its own is not a complete measure of commitment or performance.")
      ]);
    });
  }

  Hub.screens.attendance = function ([id]) {
    if (Hub.auth.role === "worker") {
      const mine = Hub.store.where("attendance", a => a.workerId === me());
      const label = eventId => (events().find(e => e.id === eventId) || { label: "Service attendance" }).label;
      return [pageHead("My attendance", "Your own service attendance record."),
        panel("History", table([["Service", a => label(a.eventId)], ["Status", a => badge(a.status)], ["Note", a => a.note || "None"]], mine, "No attendance recorded for you yet."))];
    }

    const all = events();
    const chosen = all.find(e => e.id === id) || all[0];
    const session = chosen && Hub.store.get("attendanceSessions", chosen.id);
    const picker = chosen && select(all.map(e => [e.id, e.label]), chosen.id, { id: "event-picker" });
    if (picker) picker.addEventListener("change", () => Hub.app.go("#/attendance/" + picker.value));
    const service = session && Hub.store.get("services", session.serviceId);
    const scheduledIds = service ? rules.scheduledIds(service.id) : [];
    const users = Hub.store.all("users");
    const inArea = worker => !session.functionalAreaId || worker.functionalAreaIds.includes(session.functionalAreaId);
    const scheduled = session ? users.filter(worker => scheduledIds.includes(worker.id) && inArea(worker)) : [];
    const extra = session ? users.filter(worker => !scheduledIds.includes(worker.id) && !!recordFor(session.id, worker.id) && inArea(worker)) : [];
    const others = session ? users.filter(worker => worker.active && !scheduledIds.includes(worker.id) && !recordFor(session.id, worker.id) && inArea(worker) && canRecord(worker, session)) : [];
    const addOther = () => form("Add an unscheduled person", [
      { name: "workerId", label: "Worker", type: "select", options: others.map(worker => [worker.id, worker.fullName]), required: true },
      { name: "status", label: "Status", type: "select", options: ATT_OPTIONS, required: true }
    ], async v => { await save(session.id, v.workerId, { status: v.status }); });
    const closeSession = async () => {
      await Hub.repository.update("attendance_sessions", session.id, { status: "closed" });
      Hub.store.applyRemote("update", "attendanceSessions", Object.assign({}, session, { status: "Closed" }));
      toast("Attendance session closed");
      Hub.app.refresh();
    };
    return [
      pageHead("Attendance", "Record service attendance for approved department members.", [
        Hub.auth.isLeader() && button("Create session", createSession, { kind: "primary", icon: "plus" }),
        session && session.status === "Open" && canManageSession(session) && button("Close session", () => confirm("Close attendance", "No more attendance changes can be made for this session.", "Close session", closeSession), { kind: "small" })
      ]),
      chosen ? [
        h("div", { class: "filters" }, h("div", { class: "field" }, h("label", { for: "event-picker" }, "Attendance session"), picker)),
        session.status !== "Open" && notice("This attendance session is closed.", "info"),
        panel("Scheduled workers", sheet(session, scheduled, "Nobody is scheduled. Assign duties before taking attendance.")),
        panel("Attended but not scheduled", sheet(session, extra, "No unscheduled people recorded."),
          session.status === "Open" && others.length > 0 && button("Add person", addOther, { kind: "small" }))
      ] : empty("No attendance sessions have been created yet.", Hub.auth.isLeader() && button("Create attendance session", createSession, { kind: "primary" })),
      summary()
    ];
  };
})();