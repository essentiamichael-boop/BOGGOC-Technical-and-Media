/* Training programs and registrations backed by Supabase RPCs. */
(function () {
  const { h, badge, button, fmt, names, options, panel, pageHead, list, facts, form, confirm, toast, empty } = Hub.ui;
  const TRAINING_TYPES = [["technical", "Technical"], ["media", "Media"], ["electrical", "Electrical"], ["safety", "Safety"], ["general", "General"]];
  const ATTENDANCE = [["present", "Present"], ["late", "Late"], ["absent", "Absent"], ["excused", "Excused"]];
  const me = () => Hub.auth.userId;
  const canManage = (program) => Hub.auth.isHead() || (!!program.functionalAreaId && Hub.auth.manages(program.functionalAreaId));
  const dateTimeIso = (value) => value ? new Date(value).toISOString() : null;
  const action = (fn) => async () => { try { await fn(); } catch (error) { console.error(error); toast(error.message || "Training action failed", "bad"); } };

  function syncProgram(program, patch) {
    Hub.store.applyRemote("update", "trainingSessions", Object.assign({}, program, patch));
  }

  function editProgram(program) {
    if (program && !canManage(program)) return toast("You cannot manage this training programme", "bad");
    const creating = !program;
    const areas = options.areas(creating && !Hub.auth.isHead() ? "" : "Department-wide training")
      .filter(([id]) => Hub.auth.isHead() || Hub.auth.manages(id));
    const p = program || { trainingType: "general", functionalAreaId: Hub.auth.isHead() ? "" : (areas[0] || [""])[0], startAt: "", endAt: "" };
    form(creating ? "Create training programme" : "Edit training programme", [
      { name: "title", label: "Title", value: p.title, required: true, wide: true },
      { name: "topics", label: "Description / topics", type: "textarea", value: p.topics, required: true },
      { name: "trainingType", label: "Training type", type: "select", options: TRAINING_TYPES, value: p.trainingType || "general" },
      creating && { name: "functionalAreaId", label: "Functional area", type: "select", options: areas, value: p.functionalAreaId, required: !Hub.auth.isHead() },
      { name: "facilitator", label: "Trainer / facilitator", value: p.facilitator, required: true },
      { name: "location", label: "Training location", value: p.location },
      { name: "startAt", label: "Start date and time", type: "datetime-local", value: p.startAt, required: true },
      { name: "endAt", label: "End date and time", type: "datetime-local", value: p.endAt, required: true },
      { name: "capacity", label: "Capacity (optional)", type: "number", min: 1, value: p.capacity || "" }
    ], async (v) => {
      if (v.endAt && v.startAt && v.endAt < v.startAt) return { endAt: "The end must be after the start." };
      if (creating && !Hub.auth.isHead() && !v.functionalAreaId) return { functionalAreaId: "Choose a functional area you manage." };
      if (creating && v.functionalAreaId && !Hub.auth.manages(v.functionalAreaId)) return { functionalAreaId: "Choose an area you manage." };
      const payload = {
        p_title: v.title, p_description: v.topics, p_training_type: v.trainingType,
        p_trainer_name: v.facilitator, p_training_location: v.location || null,
        p_start_date: dateTimeIso(v.startAt), p_end_date: dateTimeIso(v.endAt),
        p_capacity: v.capacity ? Number(v.capacity) : null
      };
      if (creating) {
        const id = await Hub.repository.call("create_training_program", Object.assign({}, payload, { p_functional_area_id: v.functionalAreaId || null }));
        await Hub.repository.call("publish_training_program", { p_program_id: id });
        Hub.store.applyRemote("insert", "trainingSessions", {
          id, title: v.title, topics: v.topics, trainingType: v.trainingType,
          functionalAreaId: v.functionalAreaId || "", functionalAreaIds: v.functionalAreaId ? [v.functionalAreaId] : [],
          facilitator: v.facilitator, location: v.location || "", startAt: v.startAt, endAt: v.endAt,
          date: v.startAt.slice(0, 10), capacity: v.capacity ? Number(v.capacity) : null,
          status: "Published", attendeeIds: [], registrations: []
        });
      } else {
        await Hub.repository.call("edit_training_program", Object.assign({}, payload, { p_program_id: program.id }));
        syncProgram(program, {
          title: v.title, topics: v.topics, trainingType: v.trainingType,
          facilitator: v.facilitator, location: v.location || "",
          startAt: v.startAt, endAt: v.endAt, date: v.startAt.slice(0, 10),
          capacity: v.capacity ? Number(v.capacity) : null
        });
      }
      toast(creating ? "Training programme published" : "Training programme updated");
    }, creating ? "Create and publish" : "Save changes");
  }

  async function register(program) {
    const id = await Hub.repository.call("register_for_training", { p_program_id: program.id });
    const registration = { id, workerId: me(), status: "pending", registeredAt: new Date().toISOString(),
      reviewedBy: "", reviewedAt: "", notes: "", attendanceStatus: "", attendanceNotes: "",
      completionStatus: "", certificateReference: "", completionNotes: "" };
    syncProgram(program, { registrations: (program.registrations || []).concat(registration) });
    toast("Registration submitted for approval");
    Hub.app.refresh();
  }

  async function review(program, registration, decision) {
    await Hub.repository.call("review_training_registration", {
      p_registration_id: registration.id, p_decision: decision, p_notes: null
    });
    const registrations = (program.registrations || []).map(r => r.id === registration.id
      ? Object.assign({}, r, { status: decision, reviewedBy: me(), reviewedAt: new Date().toISOString() }) : r);
    syncProgram(program, { registrations, attendeeIds: registrations.filter(r => r.status === "approved").map(r => r.workerId) });
    toast(decision === "approved" ? "Registration approved" : "Registration declined");
    Hub.app.refresh();
  }

  function attendanceForm(program, registration) {
    form("Record training attendance", [
      { name: "status", label: "Attendance", type: "select", options: ATTENDANCE, value: registration.attendanceStatus ? registration.attendanceStatus.toLowerCase() : "present" },
      { name: "notes", label: "Note (optional)", type: "textarea", value: registration.attendanceNotes }
    ], async (v) => {
      await Hub.repository.call("mark_training_attendance", {
        p_registration_id: registration.id, p_attendance_status: v.status, p_notes: v.notes || null
      });
      const registrations = (program.registrations || []).map(r => r.id === registration.id
        ? Object.assign({}, r, { attendanceStatus: v.status[0].toUpperCase() + v.status.slice(1), attendanceNotes: v.notes || "" }) : r);
      syncProgram(program, { registrations });
      toast("Attendance recorded");
    });
  }

  function completionForm(program, registration) {
    form("Record training outcome", [
      { name: "status", label: "Outcome", type: "select", options: [["completed", "Completed"], ["not_completed", "Not completed"]], value: registration.completionStatus || "completed" },
      { name: "certificateReference", label: "Certificate reference (optional)", value: registration.certificateReference },
      { name: "notes", label: "Completion notes", type: "textarea", value: registration.completionNotes }
    ], async (v) => {
      await Hub.repository.call("record_training_completion", {
        p_registration_id: registration.id, p_completion_status: v.status,
        p_certificate_reference: v.certificateReference || null, p_completion_notes: v.notes || null
      });
      const registrations = (program.registrations || []).map(r => r.id === registration.id
        ? Object.assign({}, r, { completionStatus: v.status, certificateReference: v.certificateReference || "", completionNotes: v.notes || "" }) : r);
      syncProgram(program, { registrations });
      toast("Training outcome recorded");
    });
  }

  function registrationRows(program, manager) {
    const rows = manager ? (program.registrations || []) : (program.registrations || []).filter(r => r.workerId === me());
    if (!rows.length) return empty(manager ? "No registrations yet." : "You have not registered for this programme.");
    return rows.map(registration => {
      const person = manager ? names.user(registration.workerId) : "Your registration";
      const actions = [];
      if (manager && registration.status === "pending") {
        actions.push(button("Approve", action(() => review(program, registration, "approved")), { kind: "small primary" }));
        actions.push(button("Decline", action(() => review(program, registration, "rejected")), { kind: "small danger" }));
      }
      if (manager && registration.status === "approved" && ["Published", "Completed"].includes(program.status)) {
        actions.push(button("Attendance", () => attendanceForm(program, registration), { kind: "small" }));
      }
      if (manager && program.status === "Completed" && registration.status === "approved" &&
          ["Present", "Late"].includes(registration.attendanceStatus)) {
        actions.push(button("Outcome", () => completionForm(program, registration), { kind: "small" }));
      }
      return h("div", { class: "list-row" },
        h("div", { class: "main" }, h("strong", null, person),
          h("div", { class: "meta" }, badge(registration.status), registration.attendanceStatus && badge(registration.attendanceStatus),
            registration.completionStatus && badge(registration.completionStatus === "completed" ? "Completed" : "Not completed"),
            registration.notes && h("span", null, registration.notes),
            registration.completionNotes && h("span", null, registration.completionNotes))),
        h("div", { class: "actions" }, actions));
    });
  }

  function programCard(program, worker) {
    const manager = canManage(program);
    const myRegistration = (program.registrations || []).find(r => r.workerId === me());
    const future = program.startAt && program.startAt > Hub.store.now().slice(0, 16);
    const actions = [];
    if (manager && program.status === "Draft") {
      actions.push(button("Publish", action(async () => { await Hub.repository.call("publish_training_program", { p_program_id: program.id }); syncProgram(program, { status: "Published" }); toast("Training programme published"); Hub.app.refresh(); }), { kind: "small primary" }));
    }
    if (manager && !["Completed", "Cancelled"].includes(program.status)) {
      actions.push(button("Edit", () => editProgram(program), { kind: "small" }));
      actions.push(button("Complete programme", () => confirm("Complete training", `Mark “${program.title}” completed?`, "Complete", async () => {
        await Hub.repository.call("complete_training_program", { p_program_id: program.id });
        syncProgram(program, { status: "Completed" });
        toast("Training programme completed");
        Hub.app.refresh();
      }), { kind: "small primary", disabled: program.status !== "Published" }));
      actions.push(button("Cancel", () => confirm("Cancel training", `Cancel “${program.title}”?`, "Cancel", async () => {
        await Hub.repository.call("cancel_training_program", { p_program_id: program.id });
        syncProgram(program, { status: "Cancelled" });
        toast("Training programme cancelled");
        Hub.app.refresh();
      }), { kind: "small danger" }));
    }
    if (!manager && program.status === "Published" && !myRegistration && future) {
      actions.push(button("Register", action(() => register(program)), { kind: "small primary" }));
    }
    return panel(program.title, [
      facts([
        ["Type", String(program.trainingType || "general").replace(/^./, x => x.toUpperCase())],
        ["Date", program.startAt ? fmt.dateTime(program.startAt) : fmt.date(program.date)],
        ["End", program.endAt ? fmt.dateTime(program.endAt) : "Not set"],
        ["Trainer", program.facilitator || "Not set"],
        ["Area", names.area(program.functionalAreaId)],
        ["Location", program.location || "Not set"],
        ["Capacity", program.capacity || "Not limited"],
        ["Approved participants", (program.registrations || []).filter(r => r.status === "approved").length]
      ]),
      program.topics && h("p", null, program.topics),
      myRegistration && !manager && h("p", { class: "note" }, `Your registration: ${myRegistration.status}.`),
      manager && panel("Registrations", registrationRows(program, true)),
      !manager && myRegistration && panel("Your training record", registrationRows(program, false))
    ], h("div", { class: "actions" }, badge(program.status), actions));
  }

  Hub.screens.training = function () {
    const worker = Hub.auth.role === "worker" || Hub.auth.role === "church_leadership";
    const programs = Hub.store.all("trainingSessions")
      .filter(program => worker ? program.status === "Published" : canManage(program) || program.status === "Published")
      .sort((a, b) => (a.startAt || "").localeCompare(b.startAt || ""));
    return [
      pageHead("Training", worker ? "Published programmes and your registrations." : "Manage training programmes, registrations and outcomes.",
        [Hub.auth.isLeader() && button("Create programme", () => editProgram(null), { kind: "primary", icon: "plus" })]),
      programs.length ? programs.map(program => programCard(program, worker)) : empty("No training programmes are available.")
    ];
  };
})();