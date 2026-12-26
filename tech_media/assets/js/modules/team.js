/* Worker directory and profiles. No sensitive personal details are collected. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, confirm, toast, empty, notice, rules } = Hub.ui;
  const state = { q: "", area: "", active: "", level: "" };
  const me = () => Hub.auth.userId;

  const flagged = () => Hub.store.where("dutyAssignments", (d) => rules.dutyReview(d).length).length + Hub.store.where("faultReports", (f) => rules.faultReview(f).length).length;
  const warnIfMore = (before) => { if (flagged() > before) toast(`${flagged() - before} open assignment(s) now need review. Reassign or escalate them.`, "bad"); };

  Hub.forms.worker = function (worker) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can add or edit workers", "bad");
    const w = worker || { role: "Department Worker", active: true, level: Hub.store.settings.levels[0], functionalAreaIds: [], skills: [] };
    form(worker ? "Edit worker" : "Add worker", [
      { name: "fullName", label: "Full name", value: w.fullName, required: true, hint: "Use fictional names in this demo." },
      { name: "role", label: "Role", type: "select", options: options.list(["Department Head", "Team Leader / Supervisor", "Department Worker"]), value: w.role },
      { name: "phone", label: "Phone (optional)", type: "tel", value: w.phone },
      { name: "email", label: "Email (optional)", type: "email", value: w.email },
      { name: "level", label: "Competence label", type: "select", options: options.list(Hub.store.settings.levels), value: w.level },
      { name: "availability", label: "Availability notes", value: w.availability },
      { name: "skills", label: "Skills (separate with commas)", value: (w.skills || []).join(", "), wide: true },
      { name: "functionalAreaIds", label: "Functional areas", type: "multi", options: options.areas(), value: w.functionalAreaIds, required: true },
      { name: "active", label: "Active", type: "checkbox", value: w.active },
      { name: "electricalAuthorised", label: "Confirmed as competent and authorised for electrical work", type: "checkbox", value: w.electricalAuthorised, wide: true, hint: "Demo flag only. A live system must enforce this on the server." },
      { name: "notes", label: "Notes (no health, identity or home details)", type: "textarea", value: w.notes }
    ], (v) => {
      if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { email: "Enter an email like name@example.com." };
      if (worker && worker.id === me() && !v.active) return { active: "You cannot deactivate the person you are previewing." };
      if (worker && worker.id === me() && v.role !== worker.role) return { role: "You cannot change the role of the person you are previewing." };
      const before = flagged();
      v.skills = v.skills.split(",").map((s) => s.trim()).filter(Boolean);
      v.displayName = v.fullName.split(" ")[0];
      const saved = worker ? Hub.store.update("users", worker.id, v) : Hub.store.insert("users", "user", Object.assign({ createdAt: Hub.store.today() }, v));
      Hub.store.log(me(), "saved", "worker", saved.id, `${worker ? "Updated" : "Added"} worker ${saved.fullName}`);
      toast("Worker saved");
      warnIfMore(before);
    }, "Save worker");
  };

  function profile(w) {
    const duties = Hub.store.where("dutyAssignments", (d) => d.assigneeId === w.id || d.backupAssigneeId === w.id || (d.collaboratorIds || []).includes(w.id));
    const training = Hub.store.where("trainingSessions", (t) => t.attendeeIds.includes(w.id));
    const attendance = Hub.store.where("attendance", (a) => a.workerId === w.id);
    const own = w.id === me();
    const setActive = () => {
      if (!Hub.auth.isHead()) return toast("Only the Department Head can do this", "bad");
      const before = flagged();
      Hub.store.update("users", w.id, { active: !w.active });
      Hub.store.log(me(), "saved", "worker", w.id, `${w.active ? "Reactivated" : "Deactivated"} ${w.fullName}`);
      toast(w.active ? "Worker reactivated" : "Worker deactivated");
      warnIfMore(before);
    };
    return [
      Hub.auth.role !== "worker" && h("p", null, link("Back to the team", "#/team")),
      pageHead(w.fullName, w.role + " (demo record)", [badge(w.active ? "Active" : "Inactive"),
        Hub.auth.isHead() && button("Edit worker", () => Hub.forms.worker(w), { kind: "primary" }),
        Hub.auth.isHead() && w.id !== me() && button(w.active ? "Deactivate" : "Reactivate", () => (w.active ? confirm("Deactivate worker", `Deactivate ${w.fullName}? Their history is kept.`, "Deactivate", setActive) : (setActive(), Hub.app.refresh())), { kind: w.active ? "danger" : "" })]),
      h("div", { class: "grid2" },
        panel("Profile", facts([["Functional areas", w.functionalAreaIds.map(names.area).join(", ")], ["Competence", w.level], ["Skills", w.skills.join(", ")], ["Availability", w.availability],
          ["Phone", w.phone], ["Email", w.email], ["Electrical work", w.electricalAuthorised ? "Authorised" : "Not authorised"], ["Date added", fmt.date(w.createdAt)], ["Notes", w.notes]])),
        panel("Assigned duties", list(duties.map((d) => [h("div", { class: "main" }, d.title, h("div", { class: "meta" }, names.service(d.serviceId))), badge(d.status)]), "No duties assigned."))),
      h("div", { class: "grid2" },
        panel("Training history", list(training.map((t) => [h("div", { class: "main" }, link(t.title, "#/training"), h("div", { class: "meta" }, `${fmt.date(t.date)}. Practised: ${t.topics}`), t.outcomes[w.id] && h("p", { class: "note" }, t.outcomes[w.id])), badge(t.date <= Hub.store.today() ? "Completed" : "Planned")]), "No training recorded.")),
        (Hub.auth.isLeader() || own) && panel("Attendance history", list(attendance.map((a) => [h("div", { class: "main" }, names.service(a.eventId) === "Department task" ? (Hub.store.get("trainingSessions", a.eventId) || {}).title : names.service(a.eventId)), badge(a.status)]), "No attendance recorded.")))
    ];
  }

  Hub.screens.team = function ([id]) {
    if (Hub.auth.role === "worker") return Hub.auth.user ? profile(Hub.auth.user) : empty("No demo worker is available. Switch to the Department Head role and add one.");
    if (id) {
      const w = Hub.store.get("users", id);
      return w ? profile(w) : empty("That worker was not found.", link("Back to the team", "#/team", "primary"));
    }
    return [
      pageHead("Team", "Fictional demo workers. Replace them after the department assessment.",
        [Hub.auth.isHead() && button("Add worker", () => Hub.forms.worker(), { kind: "primary", icon: "plus" })]),
      filtered([
        { key: "q", label: "Search name or skill" },
        { key: "area", label: "Functional area", type: "select", options: options.areas("All areas") },
        { key: "active", label: "Status", type: "select", options: [["", "All"], ["yes", "Active"], ["no", "Inactive"]] },
        { key: "level", label: "Competence", type: "select", options: options.list(Hub.store.settings.levels, "All levels") }
      ], state, (f) => panel("Workers", table([
        ["Name", (w) => link(w.fullName, "#/team/" + w.id)],
        ["Role", (w) => w.role],
        ["Areas", (w) => w.functionalAreaIds.map(names.area).join(", ")],
        ["Skills", (w) => w.skills.join(", ")],
        ["Competence", (w) => w.level],
        ["Status", (w) => badge(w.active ? "Active" : "Inactive")]
      ], Hub.store.where("users", (w) => matches(w.fullName + " " + w.skills.join(" "), f.q) && (!f.area || w.functionalAreaIds.includes(f.area)) && (!f.active || (f.active === "yes") === w.active) && (!f.level || w.level === f.level)), "No workers match these filters.")))
    ];
  };
})();
