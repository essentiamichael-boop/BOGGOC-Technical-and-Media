/* Attendance for services, programmes, meetings and training. Scheduled people are listed separately. */
(function () {
  const { h, badge, button, fmt, names, options, select, panel, pageHead, table, filtered, form, toast, empty, notice, rules } = Hub.ui;
  const STATUS = ["Not Recorded", "Present", "Late", "Excused", "Absent"];
  const state = { from: "", to: "" };
  const me = () => Hub.auth.userId;

  const events = () => Hub.store.all("services").map((s) => ({ id: s.id, date: s.date, label: `${s.title}, ${fmt.date(s.date)}` }))
    .concat(Hub.store.all("trainingSessions").map((t) => ({ id: t.id, date: t.date, label: `Training: ${t.title}, ${fmt.date(t.date)}` })))
    .sort((a, b) => b.date.localeCompare(a.date));
  const recordFor = (eventId, workerId) => Hub.store.all("attendance").find((a) => a.eventId === eventId && a.workerId === workerId);
  const canRecord = (w) => Hub.auth.isHead() || (Hub.auth.role === "lead" && w.functionalAreaIds.some((a) => Hub.auth.manages(a)));

  function save(eventId, workerId, patch) {
    const record = recordFor(eventId, workerId);
    const data = Object.assign({ recordedBy: me(), recordedAt: Hub.store.now() }, patch);
    if (record) Hub.store.update("attendance", record.id, data);
    else Hub.store.insert("attendance", "att", Object.assign({ eventId, workerId, status: "Not Recorded", note: "" }, data));
    Hub.store.log(me(), "recorded", "attendance", eventId, `Attendance for ${names.user(workerId)}${patch.status ? ": " + patch.status : " (note)"}`);
  }

  function sheet(eventId, workers, emptyText) {
    return table([
      ["Worker", (w) => w.fullName],
      ["Attendance", (w) => {
        const r = recordFor(eventId, w.id);
        const value = r ? r.status : "Not Recorded";
        if (!canRecord(w)) return badge(value);
        const control = select(options.list(STATUS), value, { id: "att-" + w.id, "aria-label": "Attendance for " + w.fullName });
        control.addEventListener("change", () => { save(eventId, w.id, { status: control.value }); toast("Attendance recorded"); Hub.app.refresh(); });
        return control;
      }],
      ["Note", (w) => {
        const r = recordFor(eventId, w.id);
        return h("div", null, r && r.note ? h("div", { class: "small" }, r.note) : null,
          canRecord(w) ? button("Note", () => form("Attendance note", [{ name: "note", label: "Note", type: "textarea", value: r && r.note }], (v) => { save(eventId, w.id, v); toast("Note saved"); }), { kind: "small" }) : null);
      }],
      ["Recorded", (w) => { const r = recordFor(eventId, w.id); return r ? `${names.user(r.recordedBy)}, ${fmt.dateTime(r.recordedAt)}` : "Not yet"; }]
    ], workers, emptyText);
  }

  function summary() {
    return filtered([{ key: "from", label: "From date", type: "date" }, { key: "to", label: "To date", type: "date" }], state, (f) => {
      const inPeriod = new Set(events().filter((e) => (!f.from || e.date >= f.from) && (!f.to || e.date <= f.to)).map((e) => e.id));
      const workers = Hub.auth.role === "worker" ? [Hub.auth.user].filter(Boolean) : Hub.store.where("users", (w) => w.active);
      const count = (w, s) => Hub.store.where("attendance", (a) => a.workerId === w.id && a.status === s && inPeriod.has(a.eventId)).length;
      return panel("Summary for the period", [table([["Worker", (w) => w.fullName]].concat(STATUS.slice(1).map((s) => [s, (w) => count(w, s)])), workers, "No workers to summarise."),
        h("p", { class: "small muted" }, "Attendance on its own is not a complete measure of commitment or performance.")]);
    });
  }

  Hub.screens.attendance = function ([id]) {
    if (Hub.auth.role === "worker") {
      const mine = Hub.store.where("attendance", (a) => a.workerId === me());
      const label = (eid) => (events().find((e) => e.id === eid) || { label: "Removed event" }).label;
      return [pageHead("My attendance", "Your own record only."),
        panel("History", table([["Event", (a) => label(a.eventId)], ["Status", (a) => badge(a.status)], ["Note", (a) => a.note || "None"]], mine, "No attendance recorded for you yet.")), summary()];
    }
    const all = events();
    const today = Hub.store.today();
    const chosen = all.find((e) => e.id === id) || all.find((e) => e.date <= today) || all[0];
    const picker = chosen && select(all.map((e) => [e.id, e.label]), chosen.id, { id: "event-picker" });
    if (picker) picker.addEventListener("change", () => Hub.app.go("#/attendance/" + picker.value));
    const scheduledIds = chosen ? rules.scheduledIds(chosen.id) : [];
    const users = Hub.store.all("users");
    const scheduled = users.filter((u) => scheduledIds.includes(u.id));
    const extra = users.filter((u) => !scheduledIds.includes(u.id) && recordFor(chosen && chosen.id, u.id));
    const others = users.filter((u) => u.active && !scheduledIds.includes(u.id) && !recordFor(chosen && chosen.id, u.id) && canRecord(u));
    const addOther = () => form("Add an unscheduled person", [
      { name: "workerId", label: "Worker", type: "select", options: others.map((u) => [u.id, u.fullName]), required: true },
      { name: "status", label: "Status", type: "select", options: options.list(STATUS.slice(1)) }
    ], (v) => { save(chosen.id, v.workerId, { status: v.status }); toast("Attendance recorded"); });
    return [
      pageHead("Attendance", "Record and correct attendance for a service, meeting or training session."),
      chosen ? [
        h("div", { class: "filters" }, h("div", { class: "field" }, h("label", { for: "event-picker" }, "Event"), picker)),
        panel("Scheduled workers", sheet(chosen.id, scheduled, "Nobody is scheduled. Assign duties or add people to the roster first.")),
        panel("Attended but not scheduled", sheet(chosen.id, extra, "No unscheduled people recorded."),
          others.length > 0 && button("Add person", addOther, { kind: "small" }))
      ] : empty("Create a service or training session first."),
      summary()
    ];
  };
})();
