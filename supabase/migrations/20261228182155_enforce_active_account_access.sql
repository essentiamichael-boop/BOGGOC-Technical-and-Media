-- Require an active staff profile for every authenticated data operation.
-- The profiles table keeps a narrow SELECT exception so an applicant can see
-- their own pending profile; all other profile reads remain Department-Head only.

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> 'profiles'
      AND rowsecurity = true
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS active_account_gate ON public.%I', t.tablename);
    EXECUTE format(
      'CREATE POLICY active_account_gate ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.is_active = TRUE)) WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.is_active = TRUE))',
      t.tablename
    );
  END LOOP;
END
$$;

DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Users view own profile or Department Head views all"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()) OR public.is_department_head());

DROP POLICY IF EXISTS active_profile_update_gate ON public.profiles;
CREATE POLICY active_profile_update_gate
  ON public.profiles AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.is_active = TRUE))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.is_active = TRUE));

DROP POLICY IF EXISTS active_profile_delete_gate ON public.profiles;
CREATE POLICY active_profile_delete_gate
  ON public.profiles AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.is_active = TRUE));

DROP POLICY IF EXISTS active_profile_insert_gate ON public.profiles;
CREATE POLICY active_profile_insert_gate
  ON public.profiles AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.is_active = TRUE));
