/* Supabase data gateway for BOGGOC Hub.
   Read operations are explicit and bounded to the app's public schema.
   Mutations use reviewed database RPCs; never use a service-role key here.
   Only allowlisted tables and reviewed RPCs are exposed to screen modules. */
(function () {
  const hub = window.Hub = window.Hub || {};
  const TABLES = Object.freeze([
    "profiles_directory",
    "functional_areas",
    "profile_functional_areas",
    "profile_competencies",
    "services",
    "checklist_templates",
    "checklist_template_items",
    "service_checklist_items",
    "duty_assignments",
    "equipment",
    "equipment_movements",
    "maintenance_requests",
    "attendance_sessions",
    "attendance_records",
    "department_reports",
    "announcements",
    "announcement_reads",
    "training_programs",
    "training_registrations",
    "training_attendance",
    "training_completions",
    "department_settings"
  ]);

  const RPCS = Object.freeze([
    "archive_announcement",
    "approve_equipment_movement",
    "assign_equipment_maintenance",
    "create_announcement",
    "complete_equipment_movement",
    "create_training_program",
    "cancel_training_program",
    "complete_training_program",
    "edit_announcement",
    "edit_training_program",
    "mark_announcement_as_read",
    "mark_training_attendance",
    "mark_worker_attendance",
    "publish_announcement",
    "publish_training_program",
    "record_training_completion",
    "register_for_training",
    "review_department_report",
    "review_training_registration",
    "update_department_setting",
    "update_department_settings",
    "update_my_checklist_item",
    "update_my_duty_assignment",
    "update_my_duty_assignment_note",
    "update_my_duty_assignment_with_note",
    "update_service_with_reschedule",
    "create_service_with_checklist",
    "create_checklist_template_with_items",
    "update_my_maintenance_task"
  ]);

  function db() {
    if (!hub.supabaseReady || !hub.supabase) {
      throw new Error("Supabase is unavailable. Check the connection and reload.");
    }
    if (!hub.session || !hub.session.authenticated) {
      throw new Error("Sign in before accessing department records.");
    }
    return hub.supabase;
  }

  async function readTable(name) {
    if (!TABLES.includes(name)) throw new Error("This data source is not enabled.");
    const rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await db().from(name).select("*")
        .order("id", { ascending: true }).range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return rows;
  }

  hub.repository = Object.freeze({
    tables: TABLES,
    rpcs: RPCS,
    async loadSnapshot() {
      // Fail as a unit: never render a partial snapshot as if it were complete.
      const entries = [];
      for (let index = 0; index < TABLES.length; index += 5) {
        const batch = TABLES.slice(index, index + 5);
        entries.push(...await Promise.all(batch.map(async name => [name, await readTable(name)])));
      }
      return Object.freeze(Object.fromEntries(entries));
    },
    async read(name) {
      return readTable(name);
    },
    async insert(name, record) {
      if (!TABLES.includes(name) || name === "profiles_directory") throw new Error("This data source is read-only.");
      const { data, error } = await db().from(name).insert(record).select("*").single();
      if (error) throw error;
      return data;
    },
    async update(name, id, patch) {
      if (!TABLES.includes(name) || name === "profiles_directory") throw new Error("This data source is read-only.");
      const { data, error } = await db().from(name).update(patch).eq("id", id).select("*").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("The record was not found or you do not have permission to update it.");
      return data;
    },
    async updateMyProfile(patch) {
      const allowed = ["full_name", "avatar_url"];
      if (!patch || Object.keys(patch).length === 0 || Object.keys(patch).some(key => !allowed.includes(key))) {
        throw new Error("Only your display name and profile picture can be changed here.");
      }
      const id = Hub.auth.userId;
      const { data, error } = await db().from("profiles").update(patch)
        .eq("id", id).select("id,full_name,role,is_active,avatar_url").single();
      if (error) throw error;
      return data;
    },
    async updateProfile(id, patch) {
      const allowed = ["role", "is_active"];
      if (!patch || Object.keys(patch).length === 0 || Object.keys(patch).some(key => !allowed.includes(key))) {
        throw new Error("Only role and active status can be changed here.");
      }
      const { data, error } = await db().rpc("admin_update_profile", {
        p_profile_id: id,
        p_role: Object.prototype.hasOwnProperty.call(patch, "role") ? patch.role : null,
        p_is_active: Object.prototype.hasOwnProperty.call(patch, "is_active") ? !!patch.is_active : null
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error("The staff profile could not be updated.");
      return row;
    },
    async remove(name, id) {
      if (!TABLES.includes(name) || name === "profiles_directory") throw new Error("This data source is read-only.");
      const { error } = await db().from(name).delete().eq("id", id);
      if (error) throw error;
      return true;
    },
    async call(name, args) {
      if (!RPCS.includes(name)) throw new Error("This operation is not enabled.");
      const { data, error } = await db().rpc(name, args || {});
      if (error) throw error;
      return data;
    }
  });
})();
