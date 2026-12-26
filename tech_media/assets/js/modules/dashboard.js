/* Dashboard: leader command centre, simple personal view for workers, summaries for leadership. */
(function () {
  const { h, badge, link, fmt, names, options, panel, pageHead, list, filtered, meter, statusCounts, rules, button, notice, empty } = Hub.ui;
  const state = { from: "", to: "", service: "", area: "" };

  const figure = (value, label, detail, href) => h(href ? "a" : "div", { class: "figure", href }, h("strong", null, value), h("span", null, label), h("small", null, detail));
  const upcoming = () => Hub.store.where("services", (s) => s.date >= Hub.store.today() && !["Completed", "Cancelled"].includes(s.status))
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const inRange = (date, f) => (!f.from || date >= f.from) && (!f.to || date <= f.to);

  const taskRow = (t) => [
    h("div", { class: "main" },
      link(t.title, t.phase ? `#/services/${t.serviceId}/checklist/${t.phase}` : t.serviceId ? `#/services/${t.serviceId}/roster` : "#/roster"),
      h("div", { class: "meta" }, h("span", null, names.user(t.assigneeId)), h("span", null, names.area(t.functionalAreaId)), h("span", null, "Due " + fmt.dateTime(t.dueAt)))),
    h("div", { class: "actions" }, rules.isOverdue(t) && badge("Overdue"), badge(t.status))
  ];
  const faultRow = (f) => [
    h("div", { class: "main" }, link(f.title, "#/faults/" + f.id),
      h("div", { class: "meta" }, h("span", null, names.equipment(f.equipmentId)), h("span", null, names.user(f.assignedTo)), h("span", null, "Updated " + fmt.dateTime(f.updatedAt)))),
    h("div", { class: "actions" }, badge(f.priority), badge(f.status))
  ];
  const serviceRow = (s) => [h("div", { class: "main" }, link(s.title, "#/services/" + s.id), h("div", { class: "meta" }, `${fmt.date(s.date)}, ${s.startTime}`)), badge(s.status)];

  function quickActions() {
    const head = Hub.auth.isHead();
    return [
      head && button("Create Service", () => Hub.forms.service(), { kind: "primary", icon: "plus" }),
      Hub.auth.isLeader() && button("Assign Duty", () => Hub.forms.duty(), { icon: "roster" }),
      button("Report Fault", () => Hub.forms.fault(), { icon: "faults", kind: head ? "" : "primary" }),
      head && button("Add Equipment", () => Hub.forms.equipment(), { icon: "equipment" }),
      head && button("Create Announcement", () => Hub.forms.announcement(), { icon: "announcements" })
    ];
  }

  function greeting() {
    const hour = new Date().getHours();
    const who = Hub.auth.user ? ", " + Hub.auth.user.displayName : "";
    return (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening") + who;
  }
  const subtitle = () => `${fmt.date(Hub.store.today())}. ${Hub.store.settings.displayName}.`;

  function workerView() {
    const auth = Hub.auth;
    const mine = Hub.store.all("checklistItems").concat(Hub.store.all("dutyAssignments"))
      .filter((t) => auth.owns(t) && !rules.isDone(t)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const next = upcoming().find((s) => rules.scheduledIds(s.id).includes(auth.userId));
    const duties = next ? Hub.store.where("dutyAssignments", (d) => d.serviceId === next.id && auth.owns(d)) : [];
    return [
      pageHead(greeting(), subtitle(), [button("Report a Fault", () => Hub.forms.fault(), { kind: "primary", icon: "faults" })]),
      panel("Your next duty", next ? [h("h3", null, link(`${next.title}, ${fmt.date(next.date)} at ${next.startTime}`, "#/services/" + next.id + "/checklist/before")),
        list(duties.map((d) => [h("div", { class: "main" }, d.title, h("div", { class: "meta" }, d.instructions)), badge(d.status)]), "You are scheduled, with no specific duty yet.")]
        : empty("You are not scheduled for an upcoming service."), link("All my duties", "#/roster", "small")),
      panel(`Your open tasks (${mine.length})`, list(mine.slice(0, 12).map(taskRow), "Nothing is waiting on you."))
    ];
  }

  function viewerView() {
    const items = Hub.store.all("checklistItems");
    const open = Hub.store.where("faultReports", rules.isOpenFault);
    const next = upcoming()[0];
    const nextItems = next ? items.filter((i) => i.serviceId === next.id) : [];
    return [
      pageHead("Department summary", subtitle(), [link("View reports", "#/reports", "primary", "reports")]),
      h("div", { class: "figures" },
        figure(upcoming().length, "Upcoming services", "Scheduled or in preparation"),
        figure(next ? statusCounts(nextItems).percent + "%" : "0%", "Next service readiness", next ? fmt.date(next.date) : "None scheduled"),
        figure(open.length, "Open faults", open.filter((f) => f.priority === "Critical").length + " critical"),
        figure(Hub.store.where("services", (s) => s.status === "Completed").length, "Completed services", "On record")),
      notice("This role sees summaries and reports only. Names and personal details are left out.", "info", "reports")
    ];
  }

  function leaderView() {
    const auth = Hub.auth;
    const scopeArea = (r) => auth.isHead() || auth.manages(r.functionalAreaId);
    const next = upcoming()[0];
    return [
      pageHead(greeting(), subtitle(), quickActions()),
      (() => {
        const n = Hub.store.where("dutyAssignments", (d) => scopeArea(d) && rules.dutyReview(d).length).length + Hub.store.where("faultReports", (x) => rules.faultReview(x).length).length;
        return n ? notice(`${n} open assignment(s) need review because a worker is inactive or no longer authorised. Check the Duty Roster and Faults.`, "danger") : null;
      })(),
      auth.role === "lead" && notice("Showing tasks for your functional areas: " + (auth.user ? auth.user.functionalAreaIds.map(names.area).join(", ") : "none") + ".", "info", "team"),
      filtered([
        { key: "from", label: "From date", type: "date" }, { key: "to", label: "To date", type: "date" },
        { key: "service", label: "Service", type: "select", options: options.services("All services") },
        { key: "area", label: "Functional area", type: "select", options: options.areas("All areas") }
      ], state, (f) => {
        const services = Hub.store.where("services", (s) => (!f.service || s.id === f.service) && inRange(s.date, f));
        const ids = new Set(services.map((s) => s.id));
        const match = (t) => scopeArea(t) && (!f.area || t.functionalAreaId === f.area) &&
          (t.serviceId ? ids.has(t.serviceId) : !f.service && inRange((t.dueAt || "").slice(0, 10), f));
        const items = Hub.store.where("checklistItems", match);
        const duties = Hub.store.where("dutyAssignments", match);
        const tasks = items.concat(duties).filter((t) => t.status !== "Cancelled");
        const overdue = tasks.filter(rules.isOverdue);
        const outstanding = tasks.filter((t) => !rules.isDone(t)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
        const done = tasks.filter((t) => t.status === "Completed").length;

        const focus = services.find((s) => s.id === f.service) || upcoming().find((s) => ids.has(s.id)) || null;
        const focusItems = focus ? items.filter((i) => i.serviceId === focus.id) : [];
        const counts = statusCounts(items);
        const scheduled = new Set(focus ? rules.scheduledIds(focus.id) : []);
        const recorded = focus ? Hub.store.where("attendance", (a) => a.eventId === focus.id && a.status !== "Not Recorded").length : 0;
        const chosen = f.service && Hub.store.get("services", f.service);
        const faultAreas = (x) => (Hub.store.get("users", x.assignedTo) || { functionalAreaIds: [] }).functionalAreaIds;
        const faults = Hub.store.where("faultReports", (x) => rules.isOpenFault(x) && (!f.area || faultAreas(x).includes(f.area)) &&
          (chosen ? x.serviceId === chosen.id || x.reportedAt.slice(0, 10) === chosen.date : inRange(x.reportedAt.slice(0, 10), f)));
        const critical = faults.filter((x) => x.priority === "Critical").length;
        const areas = focus ? [...new Set(focusItems.filter((i) => !rules.isDone(i)).map((i) => names.area(i.functionalAreaId)))] : [];
        const attention = focusItems.filter(rules.needsAttention);
        const roster = Hub.store.where("dutyAssignments", (d) => match(d) && !rules.isDone(d) && d.serviceId && Hub.store.get("services", d.serviceId).date >= Hub.store.today())
          .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

        return [
          h("div", { class: "figures" },
            figure(counts.percent + "%", "Checklist completion", `${counts.completed} of ${counts.applicable} applicable checks`),
            figure(done, "Tasks completed", `${outstanding.length} pending, ${overdue.length} overdue`),
            figure(`${recorded} / ${scheduled.size}`, "Attendance recorded", "of workers scheduled", "#/attendance" + (focus ? "/" + focus.id : "")),
            figure(faults.length, "Open faults", `${critical} critical`, "#/faults"),
            figure(upcoming().filter((s) => ids.has(s.id)).length, "Upcoming services", next ? "Next: " + fmt.date(next.date) : "None scheduled", "#/services")),
          panel(focus ? `Readiness: ${focus.title}, ${fmt.date(focus.date)} at ${focus.startTime}` : "Service readiness",
            focus && focusItems.length ? [
              h("div", { class: "big-percent" }, statusCounts(focusItems).percent + "%"),
              meter(focusItems, (i) => `#/services/${focus.id}/checklist/${i.phase}`),
              h("p", { class: "small muted" }, areas.length ? `${focusItems.filter((i) => !rules.isDone(i)).length} checks still open in: ${areas.join(", ")}.` : "Every applicable check is complete."),
              attention.length ? notice(`${attention.length} required before-service check(s) need attention: ${attention.map((i) => i.title).join("; ")}.`, "danger") : null
            ] : empty(focus ? "This service has no checklist yet." : "No upcoming service matches these filters."),
            focus && link("Open checklist", `#/services/${focus.id}/checklist/before`, "small")),
          h("div", { class: "grid2" },
            panel(`Outstanding tasks (${outstanding.length})`, list(overdue.concat(outstanding.filter((t) => !rules.isOverdue(t))).slice(0, 8).map(taskRow), "No outstanding tasks."), link("Open roster", "#/roster", "small")),
            h("div", null,
              panel(`Open maintenance issues (${faults.length})`, list(faults.slice(0, 5).map(faultRow), "No open faults."), link("All faults", "#/faults", "small")),
              panel("Upcoming services", list(upcoming().filter((s) => ids.has(s.id)).slice(0, 4).map(serviceRow), "Nothing upcoming.")))),
          h("div", { class: "grid2" },
            panel("Upcoming duty roster", list(roster.slice(0, 6).map((d) => [h("div", { class: "main" }, link(d.title, "#/services/" + d.serviceId + "/roster"), h("div", { class: "meta" }, `${fmt.date(Hub.store.get("services", d.serviceId).date)}, ${names.area(d.functionalAreaId)}`)), d.assigneeId ? h("span", null, names.user(d.assigneeId)) : badge("Unassigned")]), "No duties scheduled.")),
            panel("Recent activity", list(Hub.store.all("activityLog").slice(0, 8).map((a) => [h("div", { class: "main" }, h("strong", null, names.user(a.actorId) + ": "), a.summary), h("span", { class: "muted small" }, fmt.dateTime(a.timestamp))]), "No activity yet.")))
        ];
      })
    ];
  }

  Hub.forms = {};
  Hub.screens.dashboard = () => (Hub.auth.role === "worker" ? workerView() : Hub.auth.role === "viewer" ? viewerView() : leaderView());
})();
