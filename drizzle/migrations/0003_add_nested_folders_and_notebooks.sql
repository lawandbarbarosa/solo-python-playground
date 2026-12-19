ALTER TABLE public.workspace_files DROP CONSTRAINT workspace_files_name_length;
ALTER TABLE public.workspace_files DROP CONSTRAINT workspace_files_name_format;
ALTER TABLE public.workspace_files
  ADD CONSTRAINT workspace_files_name_length CHECK (char_length(name) BETWEEN 1 AND 240),
  ADD CONSTRAINT workspace_files_name_format CHECK (
    name ~ '^[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*\.(py|ipynb|txt|md|json|csv)$'
  );

CREATE TABLE public.workspace_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workspace_folders_name_length CHECK (char_length(name) BETWEEN 1 AND 240),
  CONSTRAINT workspace_folders_name_format CHECK (
    name ~ '^[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$'
  ),
  CONSTRAINT workspace_folders_user_name_unique UNIQUE (user_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_folders TO authenticated;
GRANT ALL ON public.workspace_folders TO service_role;

ALTER TABLE public.workspace_folders ENABLE ROW LEVEL SECURITY;

CREATE INDEX workspace_folders_user_updated_idx
  ON public.workspace_folders (user_id, updated_at DESC);

CREATE POLICY "Owner can read workspace folders"
  ON public.workspace_folders FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) AND (select auth.email()) = 'lawandata14@gmail.com');

CREATE POLICY "Owner can create workspace folders"
  ON public.workspace_folders FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND (select auth.email()) = 'lawandata14@gmail.com');

CREATE POLICY "Owner can update workspace folders"
  ON public.workspace_folders FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()) AND (select auth.email()) = 'lawandata14@gmail.com')
  WITH CHECK (user_id = (select auth.uid()) AND (select auth.email()) = 'lawandata14@gmail.com');

CREATE POLICY "Owner can delete workspace folders"
  ON public.workspace_folders FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) AND (select auth.email()) = 'lawandata14@gmail.com');

CREATE FUNCTION public.set_workspace_folder_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_workspace_folder_updated_at
  BEFORE UPDATE ON public.workspace_folders
  FOR EACH ROW EXECUTE FUNCTION public.set_workspace_folder_updated_at();