/* Training sessions, outcomes, competence and backup coverage. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, facts, form, toast, empty, staff } = Hub.ui;
  const me = () => Hub.auth.userId;

  // A Team Leader records observations only for people and sessions in their own areas
  const canObserve = (t) => Hub.auth.isHead() || (Hub.auth.role === "lead" && t.functionalAreaIds.some((a) => Hub.auth.manages(a)));
  const observable = (id) => Hub.auth.isHead() || (Hub.store.get("users", id) || { functionalAreaIds: [] }).functionalAreaIds.some((a) => Hub.auth.manages(a));

  function editSession(t) {
    if (!Hub.auth.isHead()) return toast("Only the Department Head can edit sessions", "bad");
    const s = t || { date: Hub.store.today(), functionalAreaIds: [], attendeeIds: [] };
    form(t ? "Edit training session" : "Create training session", [
      { name: "title", label: "Title", value: s.title, required: true, wide: true },
      { name: "date", label: "Date", type: "date", value: s.date, required: true },
      { name: "facilitator", label: "Facilitator", value: s.facilitator, required: true },
      { name: "topics", label: "Topics", type: "textarea", value: s.topics, required: true },
      { name: "functionalAreaIds", label: "Target functional areas", type: "multi", options: options.areas(), value: s.functionalAreaIds },
      { name: "attendeeIds", label: "Attendees", type: "multi", options: staff.choices({}, s.attendeeIds), value: s.attendeeIds, required: true },
      { name: "followUp", label: "Training need or follow-up action", type: "textarea", value: s.followUp },
      { name: "notes", label: "Notes", type: "textarea", value: s.notes }
    ], (v) => {
      if (v.attendeeIds.some((id) => !s.attendeeIds.includes(id) && !staff.active(id))) return { attendeeIds: "Inactive or missing workers cannot be newly added." };
      const saved = t ? Hub.store.update("trainingSessions", t.id, v) : Hub.store.insert("trainingSessions", "train", Object.assign({ outcomes: {} }, v));
      Hub.store.log(me(), "saved", "training", saved.id, `${t ? "Updated" : "Created"} training “${saved.title}”`);
      toast("Training saved");
    }, "Save session");
  }

  function outcomes(t) {
    if (!canObserve(t)) return toast("This session is outside your functional areas", "bad");
    form("Skill observations", t.attendeeIds.filter(observable).map((id) => ({ name: id, label: names.user(id), type: "textarea", value: t.outcomes[id] })),
      (v) => { Hub.store.update("trainingSessions", t.id, { outcomes: Object.assign({}, t.outcomes, v) }); toast("Observations saved"); });
  }

  const setLevel = (w) => form("Competence label for " + w.fullName, [{ name: "level", label: "Competence", type: "select", options: options.list(Hub.store.settings.levels), value: w.level }],
    (v) => { Hub.store.update("users", w.id, v); Hub.store.log(me(), "saved", "worker", w.id, `Set ${w.fullName} to ${v.level}`); toast("Competence saved"); });

  Hub.screens.training = function () {
    const worker = Hub.auth.role === "worker";
    const sessions = Hub.store.where("trainingSessions", (t) => !worker || t.attendeeIds.includes(me())).sort((a, b) => b.date.localeCompare(a.date));
    const levels = Hub.store.settings.levels;
    const coverage = Hub.store.where("functionalAreas", (a) => a.active).map((a) => ({
      area: a, people: Hub.store.where("users", (u) => u.active && u.functionalAreaIds.includes(a.id) && levels.indexOf(u.level) > 0)
    }));
    return [
      pageHead("Training", worker ? "Sessions you have joined and skills you practised." : "Sessions, observations and backup cover.",
        [Hub.auth.isHead() && button("Create session", () => editSession(), { kind: "primary", icon: "plus" })]),
      sessions.length ? sessions.map((t) => panel(t.title, [
        facts([["Date", fmt.date(t.date)], ["Facilitator", t.facilitator], ["Topics", t.topics], ["Areas", t.functionalAreaIds.map(names.area).join(", ")],
          ["Attendees", worker ? "You" : t.attendeeIds.map(names.user).join(", ")], ["Follow-up", t.followUp], ["Notes", t.notes]]),
        list(t.attendeeIds.filter((id) => (!worker || id === me()) && t.outcomes[id]).map((id) => [h("div", { class: "main" }, h("strong", null, names.user(id) + ": "), t.outcomes[id])]), "No skill observations yet.")
      ], Hub.auth.isLeader() && h("div", { class: "actions" },
        canObserve(t) && button("Observations", () => outcomes(t), { kind: "small" }),
        link("Attendance", "#/attendance/" + t.id, "small"),
        Hub.auth.isHead() && button("Edit", () => editSession(t), { kind: "small" })))) : empty("No training sessions yet."),
      !worker && panel("Backup coverage by area", table([
        ["Area", (c) => c.area.name],
        ["Competent or above", (c) => c.people.map((p) => p.fullName).join(", ") || "Nobody"],
        ["Cover", (c) => badge(c.people.length >= 2 ? "Covered" : "Needs backup", c.people.length >= 2 ? "good" : "warn")]
      ], coverage, "No functional areas are enabled.")),
      !worker && panel("Competence labels", table([
        ["Worker", (w) => link(w.fullName, "#/team/" + w.id)], ["Label", (w) => w.level],
        ["Change", (w) => (Hub.auth.isHead() ? button("Change", () => setLevel(w), { kind: "small" }) : "Department Head only")]
      ], Hub.store.where("users", (w) => w.active), "No active workers."))
    ];
  };
})();
