/* Existing Supabase profiles, approved area memberships and competencies. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, list, table, filtered, matches, facts, form, confirm, toast, empty, notice, rules } = Hub.ui;
  const state = { q: "", area: "", active: "" };
  const ROLE_OPTIONS = [
    ["worker", "Department Worker"], ["team_leader", "Technical Unit Head / Team Leader"],
    ["department_head", "Department Head"], ["church_leadership", "Read-only Church Leadership"]
  ];
  const roleLabel = value => (ROLE_OPTIONS.find(x => x[0] === value) || ["", value])[1];
  const dbRole = value => ROLE_OPTIONS.find(x => x[1] === value)?.[0] || "worker";
  const me = () => Hub.auth.userId;
  const memberships = id => Hub.store.where("profile_functional_areas", row => row.profile_id === id && row.assignment_status === "approved");
  const competencies = id => Hub.store.where("profile_competencies", row => row.profile_id === id && row.approval_status === "approved");
  const flagged = () => Hub.store.where("dutyAssignments", d => rules.dutyReview(d).length).length + Hub.store.where("faultReports", f => rules.faultReview(f).length).length;

  function updateLocalProfile(id, patch) {
    const user = Hub.store.get("users", id);
    if (!user) return;
    Hub.store.applyRemote("update", "users", Object.assign({}, user, patch));
  }

  function approveWorker(worker) {
    if (!Hub.auth.isHead() || worker.id === me() || worker.active) return toast("This account cannot be approved from here.", "bad");
    confirm("Approve registration", `Approve ${worker.fullName} as a Department Worker? You can promote them to a leadership role separately afterwards.`, "Approve as Worker", async () => {
      const remote = await Hub.repository.updateProfile(worker.id, { role: "worker", is_active: true });
      updateLocalProfile(worker.id, { role: roleLabel(remote.role), active: remote.is_active });
      toast("Registration approved. Account is now an active Worker.");
    });
  }

  function roleForm(worker) {
    if (!Hub.auth.isHead() || worker.id === me() || !worker.active) return toast("Approve the account before changing its role.", "bad");
    form("Change staff role", [
      { name: "role", label: "Role", type: "select", options: ROLE_OPTIONS, value: dbRole(worker.role) }
    ], async v => {
      const remote = await Hub.repository.updateProfile(worker.id, { role: v.role });
      updateLocalProfile(worker.id, { role: roleLabel(remote.role), active: remote.is_active });
      toast("Staff role updated");
    }, "Save role");
  }

  function accessForm(worker) {
    if (!Hub.auth.isHead() || worker.id === me()) return toast("You cannot change your own access from this screen.", "bad");
    form("Manage account status", [
      { name: "active", label: "Account active", type: "checkbox", value: worker.active }
    ], async v => {
      const before = flagged();
      const remote = await Hub.repository.updateProfile(worker.id, { is_active: !!v.active });
      updateLocalProfile(worker.id, { active: remote.is_active });
      if (flagged() > before) toast("Some assignments may need review after this access change.", "bad");
      else toast("Account status updated");
    }, "Save status");
  }

  function areaForm(worker) {
    const current = new Set(worker.functionalAreaIds || []);
    const choices = options.areas("Choose functional area").filter(([id]) => id && !current.has(id));
    if (!choices.length) return toast("This worker is already assigned to every active functional area.", "bad");
    form("Assign functional area", [
      { name: "areaId", label: "Functional area", type: "select", options: choices, required: true }
    ], async v => {
      const existing = Hub.store.where("profile_functional_areas", row => row.profile_id === worker.id && row.functional_area_id === v.areaId)[0];
      const now = new Date().toISOString();
      let remote;
      if (existing) remote = await Hub.repository.update("profile_functional_areas", existing.id, {
        assignment_status: "approved", assigned_by: me(), approved_by: me(), approved_at: now
      });
      else remote = await Hub.repository.insert("profile_functional_areas", {
        profile_id: worker.id, functional_area_id: v.areaId, assignment_status: "approved",
        assigned_by: me(), approved_by: me(), approved_at: now
      });
      Hub.store.applyRemote(existing ? "update" : "insert", "profile_functional_areas", remote);
      updateLocalProfile(worker.id, { functionalAreaIds: (worker.functionalAreaIds || []).concat(v.areaId) });
      toast("Functional area assigned");
    }, "Assign area");
  }

  function removeArea(worker, membership) {
    const areaName = names.area(membership.functional_area_id);
    confirm("Remove functional area", `Remove ${worker.fullName} from ${areaName}? Existing records remain, but area-specific access and assignments may change.`, "Remove", async () => {
      const before = flagged();
      await Hub.repository.remove("profile_functional_areas", membership.id);
      Hub.store.applyRemote("delete", "profile_functional_areas", membership);
      updateLocalProfile(worker.id, { functionalAreaIds: worker.functionalAreaIds.filter(id => id !== membership.functional_area_id) });
      if (flagged() > before) toast("Some assignments now need review.", "bad");
      else toast("Functional area removed");
    });
  }

  function electricalCompetency(worker) {
    const existing = Hub.store.where("profile_competencies", row => row.profile_id === worker.id && row.competency_code === "electrical_work")[0];
    if (existing && existing.approval_status === "approved") {
      confirm("Revoke electrical competency", `Revoke approved electrical-work competency for ${worker.fullName}?`, "Revoke", async () => {
        await Hub.repository.remove("profile_competencies", existing.id);
        Hub.store.applyRemote("delete", "profile_competencies", existing);
        updateLocalProfile(worker.id, {
          skills: worker.skills.filter(code => code !== "electrical_work"),
          electricalAuthorised: false
        });
        toast("Electrical competency revoked");
      });
      return;
    }
    confirm("Approve electrical competency", `Confirm that ${worker.fullName} has been assessed and authorised for electrical work?`, "Approve competency", async () => {
      const payload = {
        approval_status: "approved", approved_by: me(), approved_at: new Date().toISOString(),
        notes: "Approved by Department Head"
      };
      let remote;
      if (existing) remote = await Hub.repository.update("profile_competencies", existing.id, payload);
      else remote = await Hub.repository.insert("profile_competencies", Object.assign({
        profile_id: worker.id, competency_code: "electrical_work"
      }, payload));
      Hub.store.applyRemote(existing ? "update" : "insert", "profile_competencies", remote);
      updateLocalProfile(worker.id, {
        skills: Array.from(new Set((worker.skills || []).concat("electrical_work"))),
        electricalAuthorised: true
      });
      toast("Electrical competency approved");
    });
  }

  function profile(worker) {
    const duties = Hub.store.where("dutyAssignments", d => d.assigneeId === worker.id || d.backupAssigneeId === worker.id || (d.collaboratorIds || []).includes(worker.id));
    const training = Hub.store.where("trainingSessions", t => t.attendeeIds.includes(worker.id));
    const attendance = Hub.store.where("attendance", a => a.workerId === worker.id);
    const areas = memberships(worker.id);
    const skills = competencies(worker.id);
    return [
      h("p", null, link("Back to the team", "#/team")),
      pageHead(worker.fullName, worker.role, [
        badge(worker.active ? "Active" : "Awaiting approval", worker.active ? "good" : "warn"),
        !worker.active && button("Approve as Worker", () => approveWorker(worker), { kind: "primary" }),
        worker.active && button("Change role", () => roleForm(worker), { kind: "small" }),
        worker.active && button("Deactivate account", () => accessForm(worker), { kind: "small" }),
        worker.active && button("Assign area", () => areaForm(worker), { kind: "small" }),
        worker.active && button(worker.electricalAuthorised ? "Revoke electrical competency" : "Approve electrical competency", () => electricalCompetency(worker), { kind: "small" })
      ]),
      notice("People can register from the sign-in page. New accounts are held as pending Workers until you approve them. Approval activates the Worker account; changing their role is a separate action.", "info"),
      h("div", { class: "grid2" },
        panel("Account", facts([
          ["Role", worker.role], ["Status", worker.active ? "Active" : "Awaiting approval"],
          ["Functional areas", worker.functionalAreaIds.map(names.area).join(", ") || "None"],
          ["Approved competencies", skills.map(s => s.competency_code).join(", ") || "None"],
          ["Electrical work", worker.electricalAuthorised ? "Approved competency" : "Not approved"]
        ])),
        panel("Functional area access", list(areas.map(membership => [
          h("div", { class: "main" }, h("strong", null, names.area(membership.functional_area_id)),
            h("div", { class: "meta" }, "Approved " + (membership.approved_at ? fmt.date(membership.approved_at) : ""))),
          button("Remove", () => removeArea(worker, membership), { kind: "small danger" })
        ]), "No approved functional areas."))),
      panel("Assigned duties", list(duties.map(d => [
        h("div", { class: "main" }, link(d.title, d.serviceId ? "#/services/" + d.serviceId + "/roster" : "#/roster"),
          h("div", { class: "meta" }, names.service(d.serviceId))),
        badge(d.status)
      ]), "No duties assigned.")),
      panel("Training history", list(training.map(t => [
        h("div", { class: "main" }, link(t.title, "#/training"), h("div", { class: "meta" }, fmt.date(t.date))),
        badge(t.status)
      ]), "No approved training registrations.")),
      panel("Attendance history", list(attendance.map(a => {
        const session = Hub.store.get("attendanceSessions", a.eventId);
        return [h("div", { class: "main" }, session ? session.title : "Service attendance",
          h("div", { class: "meta" }, session ? fmt.date(session.date) : fmt.dateTime(a.recordedAt))),
          badge(a.status)];
      }), "No attendance recorded."))
    ];
  }

  Hub.screens.team = function ([id]) {
    if (!Hub.auth.isHead()) return empty("The team directory is restricted to the Department Head.");
    if (id) {
      const worker = Hub.store.get("users", id);
      return worker ? profile(worker) : empty("That profile was not found.", link("Back to the team", "#/team", "primary"));
    }
    return [
      pageHead("Team", "Review registrations, approve Workers and manage leadership roles."),
      (() => { const pending = Hub.store.where("users", w => !w.active); return pending.length ? notice(`${pending.length} registration(s) awaiting approval. Open an account and choose “Approve as Worker”. Role promotion is handled separately.`, "info") : notice("No registrations are currently awaiting approval.", "info"); })(),
      filtered([
        { key: "q", label: "Search name or competency" },
        { key: "area", label: "Functional area", type: "select", options: options.areas("All areas") },
        { key: "active", label: "Status", type: "select", options: [["", "All"], ["yes", "Active"], ["no", "Awaiting approval"]] }
      ], state, f => panel("Accounts", table([
        ["Name", w => h("div", { class: "team-person" }, w.avatarUrl ? h("img", { class: "team-avatar", src: w.avatarUrl, alt: "" }) : h("span", { class: "team-avatar team-avatar-fallback", "aria-hidden": "true" }, (w.displayName || "U").slice(0,1).toUpperCase()), link(w.fullName, "#/team/" + w.id))],
        ["Role", w => w.role],
        ["Functional areas", w => w.functionalAreaIds.map(names.area).join(", ") || "None"],
        ["Competencies", w => w.skills.join(", ") || "None"],
        ["Status", w => badge(w.active ? "Active" : "Awaiting approval", w.active ? "good" : "warn")]
      ], Hub.store.where("users", w => matches(w.fullName + " " + (w.skills || []).join(" "), f.q) &&
        (!f.area || w.functionalAreaIds.includes(f.area)) && (!f.active || (f.active === "yes") === w.active)),
      "No accounts match these filters.")))
    ];
  };
})();