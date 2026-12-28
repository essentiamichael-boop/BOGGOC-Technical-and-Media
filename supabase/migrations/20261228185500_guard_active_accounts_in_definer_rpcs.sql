-- Ensure every authenticated-callable SECURITY DEFINER PL/pgSQL function
-- rejects unauthenticated and inactive accounts before performing work.
-- Functions that already check is_active are left unchanged.

DO $migration$
DECLARE
  target record;
  definition text;
  guarded_definition text;
BEGIN
  FOR target IN
    SELECT p.oid
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND l.lanname = 'plpgsql'
      AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND pg_catalog.pg_get_functiondef(p.oid) NOT ILIKE '%is_active%'
  LOOP
    definition := pg_catalog.pg_get_functiondef(target.oid);
    guarded_definition := pg_catalog.regexp_replace(
      definition,
      'BEGIN',
      E'BEGIN\n  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE) THEN\n    RAISE EXCEPTION ''Your account is inactive or not authenticated.'';\n  END IF;',
      1,
      1,
      'i'
    );
    IF guarded_definition = definition THEN
      RAISE EXCEPTION 'Could not add active-account guard to function OID %', target.oid;
    END IF;
    EXECUTE guarded_definition;
  END LOOP;
END
$migration$;
