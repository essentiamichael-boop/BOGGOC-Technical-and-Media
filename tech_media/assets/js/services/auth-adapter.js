/* Auth adapter for live BOGGOC Hub accounts. Roles are read only from the
   authenticated profile loaded by Supabase; browser role switching is removed. */
window.Hub = window.Hub || {};
(function () {
  const ROLES = {
    department_head: { label: "Department Head", pages: ["dashboard", "services", "roster", "attendance", "training", "announcements", "faults", "equipment", "reports", "settings", "team"] },
    team_leader: { label: "Technical Unit Head / Team Leader", pages: ["dashboard", "services", "roster", "attendance", "training", "announcements", "faults", "equipment", "reports"] },
    worker: { label: "Department Worker", pages: ["dashboard", "services", "roster", "attendance", "training", "announcements", "faults", "equipment", "reports"] },
    church_leadership: { label: "Read-only Church Leadership", pages: ["dashboard"] }
  };
  const profile = () => Hub.session && Hub.session.profile;
  const role = () => profile() && profile().role;
  Hub.auth = {
    ROLES,
    get role() { return role() || "worker"; },
    get userId() { return profile() ? profile().id : ""; },
    get user() { return Hub.store && profile() ? Hub.store.get("users", profile().id) : null; },
    canSee(page) {
      const r = ROLES[role()];
      if (page === "profile") return !!(Hub.session && Hub.session.authenticated);
      if (!(Hub.session && Hub.session.authenticated && r && r.pages.includes(page))) return false;
      const settings = Hub.store && Hub.store.settings;
      if (page === "announcements" && settings && settings.announcementsEnabled === false) return false;
      if (page === "attendance" && settings && settings.attendanceEnabled === false) return false;
      if (page === "training" && settings && settings.trainingEnabled === false) return false;
      return true;
    },
    isHead() { return role() === "department_head"; },
    isLeader() { return role() === "department_head" || role() === "team_leader"; },
    manages(areaId) {
      if (this.isHead()) return true;
      const user = this.user;
      return role() === "team_leader" && !!user && (user.functionalAreaIds || []).includes(areaId);
    },
    owns(record) {
      const id = this.userId;
      return !!id && (record.assigneeId === id || record.backupAssigneeId === id || (record.collaboratorIds || []).includes(id));
    },
    canUpdateTask(record) { return this.manages(record.functionalAreaId) || record.assigneeId === this.userId; }
  };
})();