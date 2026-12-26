/* Service, monthly, quarterly and annual reports, built from the demo records. */
(function () {
  const { h, badge, button, link, fmt, names, options, select, panel, pageHead, table, facts, form, modal, toast, empty, notice, statusCounts, rules } = Hub.ui;
  const KINDS = { service: "Service report", monthly: "Monthly department report", quarterly: "Quarterly evaluation", annual: "Annual report" };
  const CRITERIA = ["Planning and preparation", "Service readiness", "Task completion", "Attendance and roster reliability", "Equipment stewardship", "Fault reporting and resolution", "Reporting timeliness", "Worker development", "Interdepartmental coordination", "Safety and documentation"];
  const state = { from: "", to: "", type: "", area: "" };
  let lastKind = "";

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  function period(kind) {
    const n = new Date();
    const q = Math.floor(n.getMonth() / 3) * 3;
    if (kind === "quarterly") return [iso(new Date(n.getFullYear(), q, 1)), iso(new Date(n.getFullYear(), q + 3, 0))];
    if (kind === "annual") return [`${n.getFullYear()}-01-01`, `${n.getFullYear()}-12-31`];
    return [iso(new Date(n.getFullYear(), n.getMonth(), 1)), iso(new Date(n.getFullYear(), n.getMonth() + 1, 0))];
  }
  const hideNames = () => Hub.auth.role === "viewer";
  const person = (id) => (hideNames() ? "Name withheld" : names.user(id));
  // Leadership view: also remove worker names typed into free text
  function withhold(value) {
    if (Array.isArray(value)) return value.map(withhold);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withhold(v)]));
    if (typeof value !== "string") return value;
    const words = Hub.store.all("users").flatMap((u) => [u.fullName.replace(/\s*\(demo\)/i, ""), ...u.fullName.replace(/\(.*?\)/g, "").split(/\s+/)])
      .filter((w) => w.length > 2).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return words.length ? value.replace(new RegExp(`(?<![\\p{L}])(${words.join("|")})(?![\\p{L}])( \\(demo\\))?`, "gu"), "[name withheld]") : value;
  }

  // A section is { title, columns, rows } (table) or { title, pairs } (facts)
  const tableSection = (title, columns, rows) => ({ title, columns, rows });
  const pairSection = (title, pairs) => ({ title, pairs });

  function collect(filter, serviceId) {
    const inRange = (d) => (serviceId || ((!filter.from || d >= filter.from) && (!filter.to || d <= filter.to)));
    const services = Hub.store.where("services", (s) => (serviceId ? s.id === serviceId : inRange(s.date) && (!filter.type || s.type === filter.type))).sort((a, b) => a.date.localeCompare(b.date));
    const ids = new Set(services.map((s) => s.id));
    const byArea = (t) => !filter.area || t.functionalAreaId === filter.area;
    const items = Hub.store.where("checklistItems", (i) => ids.has(i.serviceId) && byArea(i));
    const duties = Hub.store.where("dutyAssignments", (d) => byArea(d) && d.status !== "Cancelled" && (d.serviceId ? ids.has(d.serviceId) : !serviceId && inRange(d.dueAt.slice(0, 10))));
    const attendance = Hub.store.where("attendance", (a) => ids.has(a.eventId));
    const userAreas = (id) => (Hub.store.get("users", id) || { functionalAreaIds: [] }).functionalAreaIds;
    const faultArea = (f) => !filter.area || userAreas(f.assignedTo).includes(filter.area);
    const dates = new Set(services.map((s) => s.date));
    const faults = Hub.store.where("faultReports", (f) => faultArea(f) && (serviceId ? f.serviceId === serviceId || dates.has(f.reportedAt.slice(0, 10)) : inRange(f.reportedAt.slice(0, 10))));
    const training = Hub.store.where("trainingSessions", (t) => inRange(t.date) && (!filter.area || t.functionalAreaIds.includes(filter.area)));
    return { services, items, duties, attendance, faults, training };
  }

  const count = (list, test) => list.filter(test).length;
  const percent = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "No data");

  function serviceSections(s, filter) {
    const d = collect(filter, s.id);
    const r = s.report || {};
    const scheduled = rules.scheduledIds(s.id);
    const c = statusCounts(d.items);
    return [
      pairSection("Service", [["Date", fmt.date(s.date)], ["Type", s.type], ["Status", s.status], ["Venue", s.venue], ["Report author", r.author ? (hideNames() ? "Name withheld" : r.author) : "Not recorded"]]),
      hideNames() ? pairSection("Workers and attendance", [["Scheduled", scheduled.length], ["Present or late", count(d.attendance, (a) => ["Present", "Late"].includes(a.status))]])
        : tableSection("Workers and attendance", ["Worker", "Scheduled", "Attendance"], [...new Set(scheduled.concat(d.attendance.map((a) => a.workerId)))].map((id) => [names.user(id), scheduled.includes(id) ? "Yes" : "No", (d.attendance.find((a) => a.workerId === id) || { status: "Not Recorded" }).status])),
      pairSection("Checklist completion", [["Completed", `${c.completed} of ${c.applicable} (${c.percent}%)`], ["In progress", c.inProgress], ["Blocked", c.blocked], ["Not started", c.notStarted], ["Not applicable", c.na]]),
      tableSection("Technical systems status", ["Functional area", "Completed", "Outstanding"], Hub.store.all("functionalAreas").filter((a) => d.items.some((i) => i.functionalAreaId === a.id)).map((a) => {
        const own = d.items.filter((i) => i.functionalAreaId === a.id);
        return [a.name, count(own, (i) => i.status === "Completed"), count(own, (i) => !rules.isDone(i))];
      })),
      tableSection("Incidents and faults", ["Issue", "Priority", "Status"], d.faults.map((f) => [f.title, f.priority, f.status])),
      pairSection("Actions, media and recommendations", [["Actions taken", r.actionsTaken || "Not recorded"], ["Media / recording status", r.mediaStatus || "Not recorded"], ["Recommendations", r.recommendations || "Not recorded"]]),
      tableSection("Unresolved issues", ["Issue", "Status"], d.items.filter((i) => !rules.isDone(i) && (s.status === "Completed" || i.status === "Blocked")).map((i) => [i.title, i.status]).concat(d.faults.filter(rules.isOpenFault).map((f) => [f.title, f.status])))
    ];
  }

  function periodSections(kind, filter, noteKey) {
    const d = collect(filter);
    const notes = Hub.store.getReportNotes(noteKey);
    const c = statusCounts(d.items);
    const filled = count(d.duties, (x) => x.assigneeId);
    const recorded = d.attendance.filter((a) => a.status !== "Not Recorded");
    const present = count(recorded, (a) => ["Present", "Late"].includes(a.status));
    const equipment = Hub.store.all("equipment");
    const resolved = count(d.faults, (f) => !rules.isOpenFault(f));
    const open = Hub.store.where("faultReports", rules.isOpenFault);
    const pending = d.duties.filter((x) => !rules.isDone(x));
    const done = count(d.duties, (x) => x.status === "Completed");

    if (kind === "quarterly") {
      const completedServices = d.services.filter((s) => s.status === "Completed");
      const evidence = [
        `${d.services.length} services planned; ${filled} of ${d.duties.length} duties have an owner.`,
        `${c.percent}% of applicable checks completed; ${c.blocked} blocked.`,
        `${done} of ${d.duties.length} duties completed.`,
        `${present} of ${recorded.length} recorded attendances were present or late.`,
        `${count(equipment, (e) => e.operationalStatus === "Working")} of ${equipment.length} register entries are working.`,
        `${d.faults.length} faults reported; ${resolved} resolved or closed.`,
        `${count(completedServices, (s) => s.report && s.report.author)} of ${completedServices.length} completed services have a report.`,
        `${d.training.length} training session(s) in the period.`,
        `${Hub.store.all("technicalRequirements").filter((r) => r.status === "Confirmed").length} technical requirement record(s) confirmed.`,
        `${count(d.faults, (f) => f.electrical)} electrical hazard(s) reported.`
      ];
      return [tableSection("Evaluation", ["Area", "Evidence from records", "Leader's rating", "Comment"], CRITERIA.map((name, i) => [name, evidence[i], notes["rating" + i] || "Not rated", notes["comment" + i] || ""])),
        pairSection("Recommendations and decisions required", [["Recommendations", notes.recommendations || "Not recorded"]])];
    }

    return [
      tableSection("Services and programmes supported", ["Date", "Service", "Status", "Checks completed"], d.services.filter((s) => s.status !== "Cancelled").map((s) => {
        const x = statusCounts(d.items.filter((i) => i.serviceId === s.id));
        return [fmt.date(s.date), s.title, s.status, x.applicable ? x.percent + "%" : "No checklist"];
      })),
      pairSection("Roster fulfilment and attendance", [["Duties with an owner", percent(filled, d.duties.length)], ["Duties completed", percent(done, d.duties.length)], ["Present or late", percent(present, recorded.length)]]),
      pairSection("Checklist and readiness", [["Overall completion", c.applicable ? c.percent + "%" : "No data"], ["Blocked checks", c.blocked]]),
      tableSection("Equipment condition and maintenance (current)", ["Item", "Condition", "Status"], equipment.map((e) => [e.name, e.condition, e.operationalStatus])),
      pairSection("Faults", [["Reported in period", d.faults.length], ["Resolved or closed", resolved], ["Outstanding now (all dates)", open.length]]),
      tableSection("Outstanding faults", ["Issue", "Priority", "Status"], open.map((f) => [f.title, f.priority, f.status])),
      tableSection("Training completed", ["Date", "Session", "Attendees"], d.training.filter((t) => t.date <= Hub.store.today()).map((t) => [fmt.date(t.date), t.title, t.attendeeIds.length])),
      tableSection("Pending actions", ["Action", "Owner", "Due"], pending.map((x) => [x.title, person(x.assigneeId), fmt.dateTime(x.dueAt)])),
      pairSection("Coordination and decisions", [["Coordination challenges", notes.challenges || "Not recorded"], ["Recommendations / decisions required", notes.recommendations || "Not recorded"]])
    ];
  }

  function editNotes(kind, key) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can edit department report notes", "bad");
    const n = Hub.store.getReportNotes(key);
    const fields = kind === "quarterly"
      ? CRITERIA.flatMap((name, i) => [{ name: "rating" + i, label: name, type: "select", options: options.list(["Not rated", "Needs work", "Satisfactory", "Strong"]), value: n["rating" + i] }, { name: "comment" + i, label: "Comment", value: n["comment" + i] }])
      : [{ name: "challenges", label: "Coordination challenges", type: "textarea", value: n.challenges }];
    fields.push({ name: "recommendations", label: "Recommendations / decisions required", type: "textarea", value: n.recommendations });
    form("Leader's notes", fields, (v) => { Hub.store.saveReportNotes(key, v); toast("Notes saved"); }, "Save notes");
  }

  function csv(filename, sections) {
    // Prefix risky first characters so spreadsheets never run a cell as a formula
    const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const lines = [["DEMO DATA: sample records only"]];
    sections.forEach((s) => {
      lines.push([], [s.title]);
      if (s.columns) lines.push(s.columns, ...s.rows); else lines.push(...s.pairs);
    });
    const url = URL.createObjectURL(new Blob(["\ufeff" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    const a = h("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("CSV downloaded");
  }

  const renderSection = (s) => [h("h2", null, s.title), s.columns
    ? table(s.columns.map((c, i) => [c, (row) => row[i]]), s.rows, "Nothing recorded.")
    : facts(s.pairs)];

  function saved() {
    const reports = Hub.store.all("reports").slice().reverse();
    return h("div", { class: "no-print" }, panel("Saved snapshots (this browser only)", table([
      ["Report", (r) => r.contentSnapshot.title], ["Saved", (r) => fmt.dateTime(r.generatedAt)],
      ["Open", (r) => button("View", () => modal(r.contentSnapshot.title, [h("p", { class: "muted" }, "Demo data snapshot, saved " + fmt.dateTime(r.generatedAt)), r.contentSnapshot.sections.map(renderSection)]), { kind: "small" })]
    ], reports.filter((r) => !hideNames() || r.contentSnapshot.withheld), "No snapshots saved yet.")));
  }

  Hub.screens.reports = function ([kind = "monthly", serviceId]) {
    if (!KINDS[kind]) kind = "monthly";
    if (lastKind !== kind) { [state.from, state.to] = period(kind); lastKind = kind; }
    const services = Hub.store.all("services").slice().sort((a, b) => b.date.localeCompare(a.date));
    const service = kind === "service" ? Hub.store.get("services", serviceId) || services.find((s) => s.status === "Completed") || services[0] : null;
    const control = (key, label, el) => { el.id = "rep-" + key; el.addEventListener("change", () => { if (key === "service") Hub.app.go("#/reports/service/" + el.value); else { state[key] = el.value; Hub.app.refresh(); } }); return h("div", { class: "field" }, h("label", { for: "rep-" + key }, label), el); };
    const noteKey = `${kind}:${state.from}:${state.to}`;
    const bad = kind !== "service" && state.from && state.to && state.from > state.to;
    const built = bad ? [] : kind === "service" ? (service ? serviceSections(service, state) : []) : periodSections(kind, state, noteKey);
    const sections = hideNames() ? withhold(built) : built;
    const title = kind === "service" && service ? `${KINDS[kind]}: ${service.title}, ${fmt.date(service.date)}` : KINDS[kind];
    const scope = kind === "service" ? "" : `${fmt.date(state.from)} to ${fmt.date(state.to)}. ${state.type || "All service types"}. `;
    const filterLine = scope + (state.area ? names.area(state.area) : "All functional areas") + ".";

    return [
      pageHead("Reports", "Preview first, then print or export. Nothing is emailed or sent to a server.", [
        button("Print", () => window.print(), { kind: "primary", icon: "print", disabled: !sections.length }),
        button("Export CSV", () => csv(`boggoc-${kind}-report-demo.csv`, sections), { disabled: !sections.length }),
        Hub.auth.isLeader() && button("Save snapshot", () => { Hub.store.insert("reports", "rep", { reportType: kind, periodStart: service ? service.date : state.from, periodEnd: service ? service.date : state.to, generatedAt: Hub.store.now(), generatedBy: Hub.auth.userId, contentSnapshot: { title, sections } }); toast("Snapshot saved in this browser"); Hub.app.refresh(); }, { disabled: !sections.length }),
        Hub.auth.isHead() && kind !== "service" && button("Edit leader's notes", () => editNotes(kind, noteKey))
      ]),
      h("nav", { class: "tabs no-print", "aria-label": "Report type" }, Object.entries(KINDS).map(([k, l]) => h("a", { href: "#/reports/" + k, "aria-current": k === kind ? "page" : null }, l))),
      h("div", { class: "filters no-print" },
        kind === "service" ? service && control("service", "Service", select(services.map((s) => [s.id, `${s.title}, ${fmt.date(s.date)}`]), service.id)) : [
          control("from", "From date", h("input", { type: "date", value: state.from })),
          control("to", "To date", h("input", { type: "date", value: state.to })),
          control("type", "Service type", select(options.list(Hub.store.settings.serviceTypes, "All types"), state.type))],
        control("area", "Functional area", select(options.areas("All areas"), state.area))),
      bad ? notice("The From date is after the To date. Change one of them.", "danger")
        : sections.length ? h("article", { class: "panel report" },
          h("div", { class: "report-head" }, badge("Demo data", "warn"), h("h1", null, title), h("p", null, Hub.store.settings.displayName), h("p", { class: "muted small" }, `${filterLine} Generated ${fmt.dateTime(Hub.store.now())}.`)),
          sections.map(renderSection)) : empty("There is no service to report on yet."),
      !hideNames() && saved()
    ];
  };
})();
