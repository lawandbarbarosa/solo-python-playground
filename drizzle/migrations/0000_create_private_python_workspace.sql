CREATE TABLE public.workspace_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  content text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workspace_files_name_length CHECK (char_length(name) BETWEEN 1 AND 80),
  CONSTRAINT workspace_files_name_format CHECK (name ~ '^[A-Za-z0-9_][A-Za-z0-9_.-]*\.(py|txt|md|json|csv)$'),
  CONSTRAINT workspace_files_content_length CHECK (char_length(content) <= 1000000),
  CONSTRAINT workspace_files_user_name_unique UNIQUE (user_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_files TO authenticated;
GRANT ALL ON public.workspace_files TO service_role;

ALTER TABLE public.workspace_files ENABLE ROW LEVEL SECURITY;

CREATE INDEX workspace_files_user_updated_idx
  ON public.workspace_files (user_id, updated_at DESC);

CREATE POLICY "Owner can read workspace files"
  ON public.workspace_files FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    AND lower((select auth.jwt() ->> 'email')) = 'lawandata14@gmail.com'
  );

CREATE POLICY "Owner can create workspace files"
  ON public.workspace_files FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND lower((select auth.jwt() ->> 'email')) = 'lawandata14@gmail.com'
  );

CREATE POLICY "Owner can update workspace files"
  ON public.workspace_files FOR UPDATE TO authenticated
  USING (
    user_id = (select auth.uid())
    AND lower((select auth.jwt() ->> 'email')) = 'lawandata14@gmail.com'
  )
  WITH CHECK (
    user_id = (select auth.uid())
    AND lower((select auth.jwt() ->> 'email')) = 'lawandata14@gmail.com'
  );

CREATE POLICY "Owner can delete workspace files"
  ON public.workspace_files FOR DELETE TO authenticated
  USING (
    user_id = (select auth.uid())
    AND lower((select auth.jwt() ->> 'email')) = 'lawandata14@gmail.com'
  );

CREATE OR REPLACE FUNCTION public.set_workspace_file_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_workspace_file_updated_at
  BEFORE UPDATE ON public.workspace_files
  FOR EACH ROW EXECUTE FUNCTION public.set_workspace_file_updated_at();

CREATE OR REPLACE FUNCTION public.restrict_workspace_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NULL OR lower(NEW.email) IS DISTINCT FROM 'lawandata14@gmail.com' THEN
    RAISE EXCEPTION 'Batlis valley is a private workspace.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.restrict_workspace_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_workspace_file_updated_at() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER restrict_workspace_signup
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.restrict_workspace_signup();
