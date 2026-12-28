/* Service Operations: list, month view, create/edit, and the service detail tabs. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, confirm, toast, empty, notice, statusCounts, meter, rules, icon, staff } = Hub.ui;
  const STATUSES = ["Draft", "Scheduled", "In Preparation", "Ready", "In Progress", "Completed", "Cancelled"];
  const state = { q: "", type: "", status: "", from: "", to: "" };
  let view = "list";
  let month = null;
  const me = () => Hub.auth.userId;

  // The checks a new service will receive from a template or a copied service (all start open)
  function plannedItems(source) {
    const template = source && Hub.store.get("checklistTemplates", source);
    if (template) return Object.entries(template.phases).flatMap(([phase, items]) => items.map((i) => ({ phase, required: i.required, status: "Not started" })));
    return source ? Hub.store.where("checklistItems", (i) => i.serviceId === source).map((i) => ({ phase: i.phase, required: i.required, status: "Not started" })) : [];
  }

  // Returns the warning to confirm before a service is marked Ready or Completed, or null
  function readinessWarning(items, status) {
    if (!items.length) return { title: "No checklist attached", short: "no checklist attached", message: `This service has no checklist, so readiness cannot be checked. It is not the same as 100% complete. Mark the service ${status} anyway?` };
    const open = items.filter((i) => i.required && !rules.isDone(i) && (status === "Completed" || i.phase === "before"));
    if (!open.length) return null;
    const byPhase = Object.entries(Hub.checklists.PHASES).map(([k, l]) => [l, open.filter((i) => i.phase === k).length]).filter(([, n]) => n).map(([l, n]) => `${l}: ${n}`).join(", ");
    return { title: "Checks are still open", short: `${open.length} required check(s) open (${byPhase})`, message: `${open.length} required check(s) are not complete (${byPhase}). They will stay open. Mark the service ${status} anyway?` };
  }

  Hub.forms.service = function (service, draft) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can create or edit services", "bad");
    const s = draft || service || { type: Hub.store.settings.serviceTypes[0], date: Hub.store.today(), startTime: "09:00", endTime: "11:00", status: "Draft", venue: "" };
    const sources = [["", "No checklist"]]
      .concat(Hub.store.where("checklistTemplates", (t) => t.active).map((t) => [t.id, "Template: " + t.name]))
      .concat(options.services().filter(([id]) => Hub.store.where("checklistItems", (i) => i.serviceId === id).length).map(([id, l]) => [id, "Copy from: " + l]));
    form(service ? "Edit service" : "Create service", [
      { name: "title", label: "Title", value: s.title, required: true, wide: true },
      { name: "type", label: "Service type", type: "select", options: options.list(Hub.store.settings.serviceTypes), value: s.type },
      { name: "status", label: "Status", type: "select", options: options.list(STATUSES), value: s.status },
      { name: "date", label: "Date", type: "date", value: s.date, required: true },
      { name: "venue", label: "Venue / location", value: s.venue },
      { name: "startTime", label: "Start time", type: "time", value: s.startTime, required: true },
      { name: "endTime", label: "Expected finish time", type: "time", value: s.endTime, required: true },
      !service && { name: "source", label: "Starting checklist (you can change it afterwards)", type: "select", options: sources, value: draft ? draft.source : sources[1] ? sources[1][0] : "", wide: true },
      { name: "notes", label: "Notes", type: "textarea", value: s.notes }
    ], async (v) => {
      if (v.endTime <= v.startTime) return { endTime: "Finish time must be after the start time." };
      if (service && !Hub.store.get("services", service.id)) return { title: "This service no longer exists." };
      const entered = Object.assign({}, v);
      const source = v.source;
      delete v.source;
      if (source && !Hub.store.get("checklistTemplates", source) && !plannedItems(source).length) return { source: "That checklist is no longer available. Choose another." };
      // Marking Ready or Completed never ticks checks
      const planned = service ? Hub.store.where("checklistItems", (i) => i.serviceId === service.id) : plannedItems(source);
      const marking = ["Ready", "Completed"].includes(v.status) && (!service || v.status !== service.status);
      const warning = marking ? readinessWarning(planned, v.status) : null;
      const apply = async () => {
        let saved;
        const toDb = (value) => String(value || "").toLowerCase().replace(/ /g, "_");
        if (service) {
          const patch = {
            title: v.title, service_type: v.type, service_date: v.date,
            start_time: v.startTime, end_time: v.endTime, venue: v.venue || null,
            status: toDb(v.status), notes: v.notes || null
          };
          await Hub.repository.call("update_service_with_reschedule", {
            p_service_id: service.id, p_title: v.title, p_service_type: v.type,
            p_service_date: v.date, p_start_time: v.startTime, p_end_time: v.endTime,
            p_venue: v.venue || null, p_status: toDb(v.status), p_notes: v.notes || null
          });
          if (v.date !== service.date) {
            const moved = Math.round((new Date(v.date + "T12:00") - new Date(service.date + "T12:00")) / 86400000);
            Hub.store.where("checklistItems", i => i.serviceId === service.id && i.dueAt).forEach(item => {
              Hub.store.applyRemote("update", "checklistItems", Object.assign({}, item, { dueAt: v.date + item.dueAt.slice(10) }));
            });
            Hub.store.where("dutyAssignments", d => d.serviceId === service.id && !rules.isDone(d) && d.dueAt).forEach(duty => {
              const day = new Date(duty.dueAt.slice(0, 10) + "T12:00");
              day.setDate(day.getDate() + moved);
              Hub.store.applyRemote("update", "dutyAssignments", Object.assign({}, duty, { dueAt: day.toISOString().slice(0, 10) + duty.dueAt.slice(10) }));
            });
          }
          saved = Hub.store.applyRemote("update", "services", Object.assign({}, service, v));
          if (!saved) throw new Error("The service could not be refreshed after saving.");
        } else {
          const template = source && Hub.store.get("checklistTemplates", source);
          const sourceItems = !source ? [] : template
            ? Object.entries(template.phases).flatMap(([phase, items]) => items.map(item => Object.assign({}, item, { phase })))
            : Hub.store.where("checklistItems", item => item.serviceId === source);
          const checklistPayload = sourceItems.map((item, index) => {
            const [hh, mm] = v.startTime.split(":").map(Number);
            const total = Math.min(1439, Math.max(0, hh * 60 + mm + (item.offsetMin || 0)));
            const time = String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
            const dueAt = template ? v.date + "T" + time : v.date + String(item.dueAt || "").slice(10);
            return {
              template_item_id: template ? item.id : item.templateItemId || null,
              title: item.title, description: item.description || null, phase: item.phase,
              functional_area_id: item.functionalAreaId || null, assigned_to: null,
              priority: toDb(item.priority || "Normal"), is_required: item.required !== false,
              due_at: dueAt ? new Date(dueAt).toISOString() : null, sort_order: item.sortOrder || index
            };
          });
          const remote = await Hub.repository.call("create_service_with_checklist", {
            p_title: v.title, p_service_type: v.type, p_service_date: v.date,
            p_start_time: v.startTime, p_end_time: v.endTime, p_venue: v.venue || null,
            p_status: toDb(v.status), p_notes: v.notes || null, p_checklist_items: checklistPayload
          });
          saved = Hub.store.applyRemote("insert", "services", Object.assign({ workerIds: [], report: {} }, v, { id: remote.service.id }));
          (remote.checklist_items || []).forEach(row => {
            Hub.store.applyRemote("insert", "checklistItems", {
              id: row.id, serviceId: saved.id, templateItemId: row.template_item_id, phase: row.phase,
              title: row.title, description: row.description || "", functionalAreaId: row.functional_area_id,
              assigneeId: row.assigned_to || "", priority: String(row.priority || "normal").replace(/_/g, " ").replace(/^./, x => x.toUpperCase()),
              required: row.is_required, dueAt: row.due_at ? new Date(new Date(row.due_at).getTime() - new Date(row.due_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
              status: "Not started", note: row.progress_note || "", completedAt: row.completed_at || null, completedBy: row.completed_by || null
            });
          });
        }
        Hub.store.log(me(), service ? "updated" : "created", "service", saved.id, `${service ? "Updated" : "Created"} service “${saved.title}”`);
        if (warning) Hub.store.log(me(), "override", "service", saved.id, `Override: marked “${saved.title}” ${saved.status} with ${warning.short}`);
        toast("Service saved");
        Hub.app.go("#/services/" + saved.id);
      };
      if (warning) {
        setTimeout(() => confirm(warning.title, warning.message, "Mark " + v.status, apply, () => Hub.forms.service(service, entered)), 0);
        return null;
      }
      await apply();
      return null;
    }, "Save service");
  };

  function calendar(services) {
    if (!month) month = Hub.store.today().slice(0, 7);
    const [y, m] = month.split("-").map(Number);
    const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const count = new Date(y, m, 0).getDate();
    const shift = (n) => { const d = new Date(y, m - 1 + n, 1); month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; Hub.app.refresh(); };
    const cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => h("div", { class: "dow" }, d));
    for (let i = 0; i < first; i++) cells.push(h("div", { class: "blank" }));
    for (let d = 1; d <= count; d++) {
      const date = `${month}-${String(d).padStart(2, "0")}`;
      cells.push(h("div", { class: date === Hub.store.today() ? "today" : "" }, d,
        services.filter((s) => s.date === date).map((s) => h("a", { href: "#/services/" + s.id, title: `${s.title}, ${s.startTime}, ${s.status}` }, s.title))));
    }
    return panel(new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }), h("div", { class: "calendar" }, cells),
      h("div", { class: "actions" }, button("Previous month", () => shift(-1), { kind: "small" }), button("Next month", () => shift(1), { kind: "small" })));
  }

  // Workers only see services they are involved in, in the list and by direct address
  const relevant = (s) => Hub.auth.role !== "worker" || rules.scheduledIds(s.id).includes(me()) ||
    Hub.store.all("checklistItems").some((i) => i.serviceId === s.id && i.assigneeId === me()) ||
    Hub.store.all("dutyAssignments").some((d) => d.serviceId === s.id && Hub.auth.owns(d));

  function listPage() {
    const worker = Hub.auth.role === "worker";
    return [
      pageHead("Service Operations", worker ? "Services you are assigned to." : "Plan services and programmes, and track readiness.", [
        button(view === "list" ? "Calendar view" : "List view", () => { view = view === "list" ? "calendar" : "list"; Hub.app.refresh(); }, { icon: "services" }),
        Hub.auth.isHead() && button("Create Service", () => Hub.forms.service(), { kind: "primary", icon: "plus" })
      ]),
      filtered([
        { key: "q", label: "Search title or venue" },
        { key: "type", label: "Service type", type: "select", options: options.list(Hub.store.settings.serviceTypes, "All types") },
        { key: "status", label: "Status", type: "select", options: options.list(STATUSES, "All statuses") },
        { key: "from", label: "From date", type: "date" }, { key: "to", label: "To date", type: "date" }
      ], state, (f) => {
        const found = Hub.store.where("services", (s) => relevant(s) && matches(s.title + " " + s.venue, f.q) && (!f.type || s.type === f.type) && (!f.status || s.status === f.status) && (!f.from || s.date >= f.from) && (!f.to || s.date <= f.to));
        if (view === "calendar") return calendar(found);
        const today = Hub.store.today();
        const row = (s) => {
          const c = statusCounts(Hub.store.where("checklistItems", (i) => i.serviceId === s.id));
          return [h("div", { class: "main" }, h("h3", null, link(s.title, "#/services/" + s.id)), h("div", { class: "meta" }, h("span", null, `${fmt.date(s.date)}, ${s.startTime} to ${s.endTime}`), h("span", null, s.type), h("span", null, s.venue))),
            h("div", { class: "actions" }, h("span", { class: "small muted" }, c.applicable ? c.percent + "% checked" : "No checklist"), badge(s.status))];
        };
        const sorted = found.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
        return [
          panel("Upcoming", list(sorted.filter((s) => s.date >= today).map(row), "No upcoming services match.")),
          panel("Past", list(sorted.filter((s) => s.date < today).reverse().map(row), "No past services match."))
        ];
      })
    ];
  }

  function overview(s) {
    const items = Hub.store.where("checklistItems", (i) => i.serviceId === s.id);
    const scheduled = rules.scheduledIds(s.id);
    return h("div", { class: "grid2" },
      panel("Details", facts([["Type", s.type], ["Date", fmt.date(s.date)], ["Time", `${s.startTime} to ${s.endTime}`], ["Venue", s.venue], ["Notes", s.notes],
        ["Scheduled workers", scheduled.map(names.user).join(", ") || "Nobody yet"]])),
      panel("Readiness", items.length ? [h("div", { class: "big-percent" }, statusCounts(items).percent + "%"), meter(items, (i) => `#/services/${s.id}/checklist/${i.phase}`)] : empty("No checklist yet. Open the Checklist tab to add one.")));
  }

  function roster(s) {
    const duties = Hub.store.where("dutyAssignments", (d) => d.serviceId === s.id);
    return [
      panel("Duties for this service", Hub.roster.table(duties), Hub.auth.isLeader() && button("Assign Duty", () => Hub.forms.duty(null, { serviceId: s.id }), { kind: "small primary" })),
      Hub.auth.isHead() && panel("Other scheduled workers", [
        h("p", null, (s.workerIds || []).map(names.user).join(", ") || "None added."),
        button("Edit list", () => form("Scheduled workers", [{ name: "workerIds", label: "Scheduled for this service (in addition to duty owners)", type: "multi", options: staff.choices({}, s.workerIds), value: s.workerIds }],
          (v) => {
            if (v.workerIds.some((id) => !(s.workerIds || []).includes(id) && !staff.active(id))) return { workerIds: "Inactive or missing workers cannot be newly added." };
            Hub.store.update("services", s.id, v); toast("Roster saved");
          }), { kind: "small" })])
    ];
  }

  function issues(s) {
    const mine = (f) => Hub.auth.role !== "worker" || f.reportedBy === me() || f.assignedTo === me();
    const linked = Hub.store.where("faultReports", (f) => mine(f) && (f.serviceId === s.id || f.reportedAt.slice(0, 10) === s.date));
    const blocked = Hub.store.where("checklistItems", (i) => i.serviceId === s.id && i.status === "Blocked");
    return [
      panel("Blocked checks", list(blocked.map((i) => [h("div", { class: "main" }, link(i.title, `#/services/${s.id}/checklist/${i.phase}`), h("div", { class: "meta" }, i.note)), badge("Blocked")]), "Nothing is blocked.")),
      panel("Faults for this service", Hub.faults.table(linked), button("Report Fault", () => Hub.forms.fault(null, { serviceId: s.id }), { kind: "small primary" }))
    ];
  }

  function report(s) {
    const r = s.report || {};
    const edit = () => form("Post-service report", [
      { name: "actionsTaken", label: "Actions taken", type: "textarea", value: r.actionsTaken },
      { name: "mediaStatus", label: "Media / recording status", value: r.mediaStatus, hint: "Where applicable" },
      { name: "recordingRef", label: "Recording storage reference or link", value: r.recordingRef, hint: "A reference only. Do not upload video." },
      { name: "recommendations", label: "Recommendations", type: "textarea", value: r.recommendations },
      { name: "author", label: "Report author", value: r.author || (Hub.auth.user || {}).fullName, required: true }
    ], (v) => { Hub.store.update("services", s.id, { report: v }); Hub.store.log(me(), "updated", "report", s.id, `Updated the post-service report for “${s.title}”`); toast("Report saved"); });
    return [
      notice("Handle recordings responsibly, especially private pastoral moments, children and personal information.", "", "alert"),
      panel("Post-service report", facts([["Actions taken", r.actionsTaken || ""], ["Media / recording", r.mediaStatus || ""], ["Storage reference", r.recordingRef || ""], ["Recommendations", r.recommendations || ""], ["Author", r.author || ""]]),
        h("div", { class: "actions" }, Hub.auth.isLeader() && button("Edit report", edit, { kind: "small primary" }),
          Hub.auth.canSee("reports") && link("Preview full service report", "#/reports/service/" + s.id, "small")))
    ];
  }

  function detail(s, tab, phase) {
    const tabs = [["overview", "Overview"], ["roster", "Roster"], ["checklist", "Checklist"]];
    if (!tabs.some(([key]) => key === tab)) tab = "overview";
    const body = {
      overview: () => overview(s), roster: () => roster(s), checklist: () => Hub.checklists.view(s, phase),
      requirements: () => Hub.requirements.panel(s.id), issues: () => issues(s), report: () => report(s)
    };
    return [
      h("p", { class: "no-print" }, link("Back to all services", "#/services")),
      pageHead(s.title, `${fmt.date(s.date)}, ${s.startTime} to ${s.endTime}`, [badge(s.status),
        Hub.auth.isHead() && button("Edit service", () => Hub.forms.service(s), { kind: "primary" })]),
      h("nav", { class: "tabs", "aria-label": "Service sections" }, tabs.map(([k, l]) => h("a", { href: `#/services/${s.id}/${k}`, "aria-current": k === tab ? "page" : null }, l))),
      (body[tab] || body.overview)()
    ];
  }

  Hub.screens.services = function ([id, tab = "overview", phase]) {
    if (!id) return listPage();
    const service = Hub.store.get("services", id);
    return service && relevant(service) ? detail(service, tab, phase) : empty("That service was not found, or is not available to this role.", link("Back to services", "#/services", "primary"));
  };
})();
