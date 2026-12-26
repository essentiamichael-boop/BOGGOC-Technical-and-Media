/* DEMO ROLE simulation. This is NOT security: anyone can switch roles.
   Real authentication and row-level permissions will be built in Supabase later. */
window.Hub = window.Hub || {};

(function () {
  const ROLES = {
    head: { label: "Department Head", pages: ["dashboard", "services", "roster", "team", "equipment", "faults", "attendance", "reports", "training", "announcements", "settings"] },
    lead: { label: "Team Leader / Supervisor", pages: ["dashboard", "services", "roster", "team", "equipment", "faults", "attendance", "reports", "training", "announcements"] },
    worker: { label: "Department Worker", pages: ["dashboard", "services", "roster", "team", "equipment", "faults", "attendance", "training", "announcements"] },
    viewer: { label: "Read-only Church Leadership", pages: ["dashboard", "reports"] }
  };
  const KEY = "boggoc-hub-role";
  let state = { role: "head", userId: "user_001" };
  try { state = Object.assign(state, JSON.parse(window.localStorage.getItem(KEY) || "{}")); } catch (e) { /* use default */ }
  if (!ROLES[state.role]) state.role = "head";

  const remember = () => { try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* session only */ } };

  // People who can be previewed for a role
  const peopleFor = (role) => Hub.store.where("users", (u) => u.active && u.role === ROLES[role].label);

  Hub.auth = {
    ROLES,
    peopleFor,
    get role() { return state.role; },
    get userId() {
      const people = state.role === "viewer" ? [] : peopleFor(state.role);
      if (people.some((p) => p.id === state.userId)) return state.userId;
      return people.length ? people[0].id : "";
    },
    get user() { return Hub.store.get("users", this.userId); },
    setRole(role) { state = { role, userId: "" }; remember(); },
    setUser(userId) { state.userId = userId; remember(); },
    canSee(page) { return ROLES[state.role].pages.includes(page); },
    isHead() { return state.role === "head"; },
    isLeader() { return state.role === "head" || state.role === "lead"; },
    // Leaders manage their own functional areas; the head manages all of them.
    manages(areaId) {
      if (state.role === "head") return true;
      return state.role === "lead" && !!this.user && this.user.functionalAreaIds.includes(areaId);
    },
    // Is this duty or checklist item assigned to the current demo person?
    owns(record) {
      const id = this.userId;
      return !!id && (record.assigneeId === id || record.backupAssigneeId === id || (record.collaboratorIds || []).includes(id));
    },
    canUpdateTask(record) { return state.role !== "viewer" && (this.manages(record.functionalAreaId) || this.owns(record)); }
  };
})();
