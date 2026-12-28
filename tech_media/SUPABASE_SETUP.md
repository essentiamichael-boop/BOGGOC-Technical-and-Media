# Supabase integration setup

This branch prepares the BOGGOC Hub frontend for its existing Supabase project.

## Project
- Project ref: `bshgvskxsnyqgrhehscb`
- Project URL: `https://bshgvskxsnyqgrhehscb.supabase.co`
- Supabase plan target: Free
- Frontend directory: `tech_media/`

## Browser configuration
The browser client must use only the Supabase publishable/anon key. Never put a service-role key, database password, JWT signing secret, or other privileged secret in frontend files or GitHub.

Create a Supabase publishable key in the Supabase dashboard and place it in the local configuration file described by the integration code. The publishable key is intended for browser use; Row Level Security (RLS) remains the actual authorization boundary.

## Integration sequence
1. Add Supabase JS v2 browser client and a local configuration file.
2. Replace demo role selection with Supabase Auth sign-in and session handling.
3. Load profile identity and role from the protected database, using `profiles_directory` for staff directory data.
4. Map the existing screens to the current public tables and approved RPCs.
5. Keep the demo store as an explicit offline/demo fallback only; never mix demo identities with authenticated production data.
6. Tighten direct profile-table reads only after the frontend has moved staff-directory reads to `profiles_directory`.
7. Test each role and inactive-account behavior before proposing a pull request.

## Existing data protection
Do not seed the production database with demo records, reset existing tables, or expose the Supabase service-role key. Existing database records must be preserved.
