# BOGGOC Hub — Supabase integration contract

This document is the implementation contract for connecting the existing `tech_media/` application to the existing Supabase project. It is intentionally additive: do not reset, truncate, rename, or seed production tables with demo data.

## 1. Authentication and identity

- Use Supabase Auth email/password sign-in and persisted sessions.
- On every startup, call `auth.getSession()`; subscribe to `onAuthStateChange`.
- Fetch the signed-in user's own `profiles` row by `id = auth.uid()` for identity and authorization context. The RLS policy permits a user to see their own row; use `profiles_directory` for staff directory listings.
- Stop the session and block application access if the profile is missing or `is_active = false`.
- Never read a role from localStorage, URL parameters, user metadata, or a form. Role comes from the protected profile row.
- Never allow the client to promote itself, reactivate itself, or change its own email/role. Existing trigger and RLS controls are authoritative.
- Sign out must clear the UI's in-memory user state. Supabase handles token persistence/refresh.
- Public self-registration may create an Auth account, but the database trigger must assign the fixed `worker` role and `is_active = false`. Never accept role, activation, competency or area membership from browser metadata. Password recovery and privileged account changes remain separate protected flows.

Three existing profile rows currently correspond to Auth users. They are placeholder profile names ("New Worker") and should be corrected by an authorised Department Head or a controlled account onboarding flow before normal staff use. Do not infer or expose passwords.

## 2. Data mapping

All IDs from Supabase are UUIDs. Keep UUIDs as IDs in the frontend; do not generate demo-style IDs for production rows.

| Existing frontend collection | Supabase source | Important field translation |
|---|---|---|
| users | profiles + profiles_directory + profile_functional_areas + profile_competencies | full_name → fullName; role → role; is_active → active; approved memberships only → functionalAreaIds |
| functionalAreas | functional_areas | is_active → active |
| services | services | service_date → date; service_type → type; start_time/end_time retained; status values require UI mapping |
| checklistTemplates | checklist_templates + checklist_template_items | template items grouped by phase; is_active → active; is_required → required |
| checklistItems | service_checklist_items | assigned_to → assigneeId; due_at → dueAt; status enum mapped from snake_case |
| dutyAssignments | duty_assignments | assigned_to → assigneeId; backup_worker_id → backupAssigneeId; collaborator_ids → collaboratorIds; needs_backup/electrical/progress_note retained; due_at → dueAt |
| equipment | equipment | functional_area_id → functionalAreaId; asset_code retained |
| equipmentMovements | equipment_movements | assigned_to → assignedTo; source_area_id/destination_area_id map to source/destination |
| faultReports | maintenance_requests | fault_title → title; fault_description → description; requires_electrical_authorisation → electrical |
| attendance | attendance_sessions + attendance_records | session header and worker records must be joined; use mark_worker_attendance RPC for authorised marking |
| reports | department_reports | report_content/highlights/challenges/recommendations retained |
| announcements | announcements + announcement_reads | read state is per signed-in worker; use mark_announcement_as_read RPC |
| trainingSessions | training_programs + training_registrations + training_attendance + training_completions | join registrations/attendance/completion; use guarded RPCs for lifecycle actions |
| settings | department_settings | JSON setting_value keyed by setting_key |

### Features in the demo with no safe direct database equivalent

- `activityLog`: do not write a client-controlled audit trail and do not pretend it is authoritative. Use database-generated audit logging only if/when designed.
- `reportNotes`: map to existing `department_reports` fields where appropriate; do not invent a second private store.
- `technical requirements`: no matching table currently exists. Keep hidden/disabled in production until a separate schema and permission design is approved.
- Template phase offsets: stored in the additive `checklist_template_items.offset_minutes` column and applied when service checklist items are created.\n- Equipment inventory/movements: additive quantity, custodian, expected-return, return-condition and related-issue fields support the approval and receipt workflow.\n- Maintenance reports: additive system, location, impact, due-date and updated-at fields preserve the original report and track assigned-worker progress.

## 3. Permission model

- Database RLS is the security boundary. Frontend role checks only control presentation.
- Department Head: global administration where existing RLS/RPC permits.
- Team Leader: only approved functional areas managed by `can_manage_functional_area`.
- Worker: own assigned tasks, own attendance/registrations/reads, and public-to-members records allowed by RLS.
- Church Leadership: the current database profile role is not automatically equivalent to a frontend "viewer" role. Define and test exact read permissions before exposing a read-only dashboard.
- Never use the old demo role selector in production.
- Use existing RPCs for guarded workflows: equipment movement approval/completion, maintenance assignment, announcement create/edit/publish/archive/read, attendance marking/summary, training create/edit/publish/cancel/complete/registration/review/attendance/completion, functional-area requests/reviews, report review, and task updates.
- Do not blanket-revoke EXECUTE from SECURITY DEFINER functions. Review each RPC's internal auth, active-account, role, and area checks.

## 4. Data loading and write behavior

The current screen modules use a synchronous in-memory store. Supabase calls are asynchronous. Do not bolt direct Supabase calls into individual screen event handlers or leave localStorage as the production write target.

Implement a dedicated repository layer that:
1. Loads only tables/views the current user is permitted to read.
2. Normalises database rows into a documented in-memory view model.
3. Persists each user action to Supabase and awaits the result before showing success.
4. Rolls back/reloads the affected record when a write fails.
5. Never falls back silently to demo data after a production login or network error.
6. Does not download data that RLS has not made visible.
7. Uses RPCs for multi-step workflows and lifecycle transitions.

## 5. Profile privacy

The safe `profiles_directory` view exposes only `id, full_name, role, is_active`. Migrate all directory UI reads to this view first. Only after confirming no frontend path requires broad direct profile reads should the broad `profiles` SELECT policy be narrowed. Keep own-profile reads available. Never expose phone/email to ordinary directory views.

## 6. Testing checklist before production

- [ ] Unauthenticated visitors cannot see department data.
- [ ] Invalid password shows a generic sign-in error; no account enumeration.
- [ ] Missing/inactive profile is denied access.
- [ ] Each role sees only the records allowed by RLS.
- [ ] A worker cannot read another worker's private attendance, training, or assigned task data.
- [ ] A team leader cannot administer another functional area.
- [ ] A worker cannot edit roles, active status, or email.
- [ ] Department Head administration works without exposing sensitive profile fields to other users.
- [ ] All writes await Supabase success and show failure accurately.
- [ ] Network/offline errors never switch to demo mode.
- [ ] Demo reset and role-switch controls are unavailable in production.
- [ ] Existing production records remain unchanged through migration and rollout.
- [ ] Test on mobile browser and deployed preview URL.

## 7. Free-plan constraints

Use only the existing Supabase project and free-tier-compatible Auth, Database, and browser client features. Do not create Supabase development branches, paid add-ons, paid email providers, or storage buckets unless a genuinely required free-tier path has been verified. Do not place service-role credentials in GitHub or browser code.


## 8. Current staged implementation status

The branch `supabase-backend-integration` currently includes:
- Supabase Auth sign-in and active-profile verification; browser role switching is removed.
- Authenticated, paginated reads and a normalised in-memory view model; no local demo-data fallback.
- Live database operations for services, service checklist items, checklist templates and duty assignments.
- Atomic RPCs for service creation with checklist rows, service date rescheduling and checklist template creation.
- Worker task updates routed through active-account and assignment-checked RPCs.
- The UI exposes Dashboard, Service Operations, Checklists, Duty Roster, Attendance, Training, Announcements, Equipment, Maintenance/Faults, Reports, Settings and Department Head administration of team profiles. Public self-registration creates inactive Worker profiles; Department Head approval is required before access.
- The database has no critical security findings and no performance warnings at the last check. This does not replace real-account end-to-end testing.

This branch is not deployed or merged. Before production use, test every role with real accounts on desktop and mobile, confirm all RLS denial paths, and decide whether to add an in-app invitation service. Equipment transfer requests and the old technical-requirements tracker are not exposed in this staged version.
