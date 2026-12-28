# Supabase integration setup

This branch connects the BOGGOC Hub frontend to the existing Supabase project. It is a staged integration and is not yet approved for production deployment.

## Project
- Project ref: `bshgvskxsnyqgrhehscb`
- Project URL: `https://bshgvskxsnyqgrhehscb.supabase.co`
- Supabase plan target: Free
- Frontend directory: `tech_media/`
- Git branch: `supabase-backend-integration`

## Browser configuration
The browser client uses only the project's Supabase publishable key. Never put a service-role key, database password, JWT signing secret, or other privileged secret in frontend files or GitHub.

Row Level Security (RLS) remains the actual authorization boundary. The frontend reads the signed-in user's profile from Supabase Auth and the protected `profiles` table; directory data comes from `profiles_directory`.

## Implemented in this branch
1. Supabase JS v2 browser client and public configuration.
2. Email/password sign-in, persisted sessions, active-profile verification and sign-out.
3. Authenticated snapshot loading with paginated reads; no demo fallback after sign-in.
4. Database-to-screen normalizer for existing records.
5. Supabase-backed service creation/editing, including atomic service creation with copied checklist items and atomic date rescheduling.
6. Supabase-backed checklist item creation, editing, status, notes, deletion, copying and template creation.
7. Supabase-backed duty assignment creation/editing and worker status progression with guarded RPCs.
8. Async form/confirmation handling so the UI waits for database results.
9. Demo role switching removed. Only Dashboard, Service Operations, Checklists and Duty Roster are currently exposed; other modules remain disabled until their writes are migrated.

## Remaining before production
- Add a secure in-app invitation flow if desired. Until then, new accounts must be invited through Supabase Authentication; the Team screen manages existing profiles only.\n- Finish real-account end-to-end and mobile-browser testing, including all role/permission combinations.
- Verify every role and workflow with real test accounts.
- Test the deployed preview in mobile browsers.
- Review all RLS behavior and error states.
- Get explicit approval before merging or deploying.

## Existing data protection
Do not seed the production database with demo records, reset existing tables, or expose privileged credentials. Existing database records must be preserved.
