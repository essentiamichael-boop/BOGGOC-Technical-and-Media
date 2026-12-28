/* Convert the authenticated Supabase snapshot into the UI read model.
   This module never writes. Screen mutations use the repository gateway and RLS/RPCs. */
(function () {
  const hub = window.Hub = window.Hub || {};
  const arr = (s, key) => Array.isArray(s[key]) ? s[key] : [];
  const dateOnly = (v) => v ? String(v).slice(0, 10) : "";
  const timeOnly = (v) => v ? String(v).slice(0, 5) : "";
  const localDateTime = (v) => { if (!v) return ""; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v).slice(0, 16) : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const label = (v) => String(v || "").split("_").map(x => x ? x[0].toUpperCase() + x.slice(1) : "").join(" ");
  const roleLabel = (v) => ({ department_head:"Department Head", team_leader:"Team Leader / Supervisor", worker:"Department Worker", church_leadership:"Read-only Church Leadership" }[v] || label(v));
  const statusLabel = (v) => ({ assigned:"Not started", accepted:"Accepted", not_started:"Not started", in_progress:"In progress", not_applicable:"Not applicable", in_preparation:"In Preparation", daily_operations:"Daily Operations", weekly_report:"Weekly Report", service_readiness:"Service Readiness" }[v] || label(v));
  const userAreas = (rows, id) => rows.filter(x => x.profile_id === id && x.assignment_status === "approved").map(x => x.functional_area_id);
  const userSkills = (rows, id) => rows.filter(x => x.profile_id === id && x.approval_status === "approved").map(x => x.competency_code);
  const settingsDefaults = {
    displayName: "Technical, Media & Electrical Services Department",
    timezone: "Africa/Lagos", announcementsEnabled: true, attendanceEnabled: true, trainingEnabled: true,
    shortName: "TME Services",
    oversight: "Church leadership",
    serviceTypes: ["Sunday Service", "Midweek Service", "Special Programme", "Department Meeting"],
    categories: ["Audio", "Microphones", "Mixers", "Speakers", "Projection/display", "Computers", "Cameras", "Lighting", "Electrical accessories", "Cables/adapters", "Other"],
    levels: ["Beginner", "Competent Operator", "Team Lead/Trainer"]
  };

  hub.normalizeSnapshot = function (s, currentProfile) {
    const memberships = arr(s, "profile_functional_areas");
    const competencies = arr(s, "profile_competencies");
    const profiles = arr(s, "profiles_directory");
    const areas = arr(s, "functional_areas");
    const users = profiles.map(p => ({
      id: p.id, fullName: p.full_name, displayName: String(p.full_name || "").trim().split(/\s+/)[0] || "there", avatarUrl: p.avatar_url || "",
      email: "", phone: "", role: p.role, roleLabel: roleLabel(p.role), active: !!p.is_active,
      functionalAreaIds: userAreas(memberships, p.id), skills: userSkills(competencies, p.id),
      level: userSkills(competencies, p.id)[0] || "", availability: "", electricalAuthorised: userSkills(competencies, p.id).some(code => ["electrical_authorised", "electrical_authorized", "electrical_work"].includes(String(code).toLowerCase())),
      notes: "", createdAt: ""
    }));
    if (currentProfile && !users.some(u => u.id === currentProfile.id)) {
      users.push({ id: currentProfile.id, fullName: currentProfile.fullName, displayName: String(currentProfile.fullName || "").trim().split(/\s+/)[0] || "there", avatarUrl: currentProfile.avatarUrl || "",
        role: currentProfile.role, roleLabel: roleLabel(currentProfile.role), active: true, functionalAreaIds: userAreas(memberships, currentProfile.id), skills: userSkills(competencies, currentProfile.id),
        email: "", phone: "", level: userSkills(competencies, currentProfile.id)[0] || "", availability: "", electricalAuthorised: userSkills(competencies, currentProfile.id).some(code => ["electrical_authorised", "electrical_authorized"].includes(String(code).toLowerCase())), notes: "", createdAt: "" });
    }
    const functionalAreas = areas.map(a => ({ id:a.id, name:a.name, description:a.description || "", active:!!a.is_active }));
    const services = arr(s,"services").map(x => ({ id:x.id, title:x.title, type:x.service_type, date:dateOnly(x.service_date),
      startTime:timeOnly(x.start_time), endTime:timeOnly(x.end_time), venue:x.venue || "", status:statusLabel(x.status), notes:x.notes || "", workerIds:[], report:{} }));
    const templateItems = arr(s,"checklist_template_items");
    const checklistTemplates = arr(s,"checklist_templates").map(t => {
      const phases = { before:[], during:[], after:[] };
      templateItems.filter(i => i.template_id === t.id).forEach(i => {
        const phase = phases[i.phase] ? i.phase : "before";
        phases[phase].push({ id:i.id, title:i.title, description:i.description || "", functionalAreaId:i.functional_area_id,
          priority:label(i.priority) || "Normal", required:!!i.is_required, offsetMin:i.offset_minutes || 0, sortOrder:i.sort_order || 0 });
      });
      Object.values(phases).forEach(a => a.sort((x,y)=>(x.sortOrder||0)-(y.sortOrder||0)));
      return { id:t.id, name:t.name, serviceType:"", phases, active:!!t.is_active };
    });
    const checklistItems = arr(s,"service_checklist_items").map(i => ({ id:i.id, serviceId:i.service_id, templateItemId:i.template_item_id,
      phase:i.phase, title:i.title, description:i.description || "", functionalAreaId:i.functional_area_id, assigneeId:i.assigned_to || "",
      priority:label(i.priority) || "Normal", required:!!i.is_required, dueAt:localDateTime(i.due_at), status:statusLabel(i.status), note:i.progress_note || "",
      completedAt:i.completed_at || "", completedBy:i.completed_by || "" }));
    const dutyAssignments = arr(s,"duty_assignments").map(d => ({ id:d.id, serviceId:d.service_id || "", title:d.title, instructions:d.instructions || "",
      assigneeId:d.assigned_to || "", backupAssigneeId:d.backup_worker_id || "", collaboratorIds:[], functionalAreaId:d.functional_area_id,
      dueAt:localDateTime(d.due_at), priority:label(d.priority) || "Normal", status:statusLabel(d.status), needsBackup:!!d.needs_backup, electrical:!!d.electrical, collaboratorIds:d.collaborator_ids || [], note:d.progress_note || "" }));
    const equipment = arr(s,"equipment").map(e => ({ id:e.id, name:e.name, category:e.category || "Other",
      assetCode:e.asset_code || "", brand:e.brand || "", model:e.model || "", brandModel:[e.brand,e.model].filter(Boolean).join(" "),
      serialNumber:e.serial_number || "", quantity:e.quantity || 1, functionalAreaId:e.functional_area_id || "",
      condition:label(e.condition) || "Unknown",
      operationalStatus:({ available:"Available", in_use:"In Use", under_maintenance:"Under Maintenance", missing:"Missing", retired:"Retired" })[e.availability] || label(e.availability),
      location:e.current_location || "", custodianId:e.custodian_id || "", acquiredAt:e.purchase_date || "",
      lastInspectionAt:dateOnly(e.last_inspection_date), notes:e.notes || "" }));
    const equipmentMovements = arr(s,"equipment_movements").map(m => ({ id:m.id, equipmentId:m.equipment_id, movementType:label(m.movement_type),
      quantity:m.quantity || 1, assignedTo:m.assigned_to || "", issuedTo:m.assigned_to || "", issuedBy:m.requested_by || "",
      issuedAt:m.created_at || "", expectedReturnAt:localDateTime(m.expected_return_at), returnedAt:m.movement_type === "return" && m.status === "completed" ? m.completed_at || "" : "",
      conditionOnReturn:label(m.condition_on_return), status:label(m.status), relatedMovementId:m.related_movement_id || "",
      sourceAreaId:m.source_area_id || "", destinationAreaId:m.destination_area_id || "" }));
    const faultReports = arr(s,"maintenance_requests").map(f => ({ id:f.id, title:f.fault_title, description:f.fault_description || "",
      equipmentId:f.equipment_id || "", systemName:f.system_name || "", location:f.location || "", reportedBy:f.reported_by, reportedAt:f.created_at || "", dueAt:dateOnly(f.due_at),
      priority:({ low:"Low", medium:"Normal", high:"High", critical:"Critical" })[f.severity] || label(f.severity), impact:f.impact || "", assignedTo:f.assigned_to || "", status:statusLabel(f.status), electrical:!!f.requires_electrical_authorisation,
      resolutionNotes:f.repair_notes || "", resolvedAt:f.resolved_at || "", updates:[], updatedAt:f.updated_at || f.created_at || "" }));
    const attendanceSessions = arr(s,"attendance_sessions").map(a => ({ id:a.id, serviceId:a.service_id || "", title:a.title, sessionType:a.session_type, functionalAreaId:a.functional_area_id || "", date:dateOnly(a.session_date), startTime:timeOnly(a.start_time), endTime:timeOnly(a.end_time), status:statusLabel(a.status) }));
    const attendance = arr(s,"attendance_records").map(a => ({ id:a.id, eventId:a.session_id, workerId:a.worker_id, status:label(a.attendance_status),
      recordedBy:a.marked_by || "", recordedAt:a.checked_in_at || a.created_at || "", note:a.notes || "" }));
    const reports = arr(s,"department_reports").map(r => ({ id:r.id, title:r.title, type:r.report_type, functionalAreaId:r.functional_area_id,
      date:dateOnly(r.report_date), periodStart:dateOnly(r.period_start), periodEnd:dateOnly(r.period_end), content:r.report_content || "", highlights:r.highlights || "", challenges:r.challenges || "",
      recommendations:r.recommendations || "", status:statusLabel(r.status), submittedBy:r.submitted_by, reviewedBy:r.reviewed_by, reviewedAt:r.reviewed_at || "",
      reviewNotes:r.review_notes || "", createdAt:r.created_at || "", updatedAt:r.updated_at || "" }));
    const reads = arr(s,"announcement_reads");
    const announcements = arr(s,"announcements").map(a => ({ id:a.id, title:a.title, body:a.message, category:label(a.announcement_type),
      authorId:a.created_by, createdAt:dateOnly(a.created_at), expiresAt:dateOnly(a.expires_at), pinned:a.priority === "important", publishAt:a.publish_at || "", priority:a.priority,
      readBy:reads.filter(r => r.announcement_id === a.id).map(r => r.worker_id), status:a.status }));
    const registrations = arr(s,"training_registrations");
    const trainingAttendance = arr(s,"training_attendance");
    const trainingCompletions = arr(s,"training_completions");
    const trainingSessions = arr(s,"training_programs").map(t => {
      const joined = registrations.filter(r => r.program_id === t.id).map(r => {
        const attendance = trainingAttendance.find(a => a.registration_id === r.id);
        const completion = trainingCompletions.find(c => c.registration_id === r.id);
        return {
          id: r.id, workerId: r.worker_id, status: r.registration_status,
          registeredAt: r.registered_at || "", reviewedBy: r.reviewed_by || "",
          reviewedAt: r.reviewed_at || "", notes: r.notes || "",
          attendanceStatus: attendance ? statusLabel(attendance.attendance_status) : "",
          attendanceNotes: attendance ? attendance.notes || "" : "",
          completionStatus: completion ? completion.completion_status : "",
          certificateReference: completion ? completion.certificate_reference || "" : "",
          completionNotes: completion ? completion.completion_notes || "" : ""
        };
      });
      return {
        id:t.id, title:t.title, date:localDateTime(t.start_date).slice(0, 10), startAt:localDateTime(t.start_date),
        endAt:localDateTime(t.end_date), facilitator:t.trainer_name || "", topics:t.description || "",
        trainingType:t.training_type, functionalAreaId:t.functional_area_id || "",
        functionalAreaIds:t.functional_area_id ? [t.functional_area_id] : [],
        attendeeIds:joined.filter(r => r.status === "approved").map(r => r.workerId),
        registrations:joined, capacity:t.capacity, location:t.training_location || "",
        status:statusLabel(t.status)
      };
    });
    const settingRows = arr(s,"department_settings");
    const settings = Object.assign({}, settingsDefaults);
    const settingMap = {
      department_name: "displayName", timezone: "timezone",
      announcements_enabled: "announcementsEnabled", attendance_enabled: "attendanceEnabled",
      training_enabled: "trainingEnabled"
    };
    settingRows.forEach(r => {
      const key = settingMap[r.setting_key] || r.setting_key;
      if (Object.prototype.hasOwnProperty.call(settingsDefaults, key)) settings[key] = r.setting_value;
    });
    return { version:1, settings, users, functionalAreas, profile_functional_areas:memberships, profile_competencies:competencies, services, checklistTemplates, checklistItems, dutyAssignments,
      equipment, equipmentMovements, faultReports, attendance, attendanceSessions, reports, reportNotes:{}, announcements, trainingSessions,
      technicalRequirements:[], activityLog:[] };
  };
})();