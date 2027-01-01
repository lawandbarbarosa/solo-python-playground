-- Keep the database filename rules in sync with src/lib/workspace.ts.
-- Spaces are valid inside file and folder names; slashes separate path segments.
ALTER TABLE public.workspace_files
  DROP CONSTRAINT IF EXISTS workspace_files_name_format;

ALTER TABLE public.workspace_files
  ADD CONSTRAINT workspace_files_name_format CHECK (
    name ~ '^([A-Za-z0-9_][A-Za-z0-9_. -]*/)*([A-Za-z0-9_][A-Za-z0-9_. -]*|\.[A-Za-z0-9_][A-Za-z0-9_. -]*)$'
  );

ALTER TABLE public.workspace_folders
  DROP CONSTRAINT IF EXISTS workspace_folders_name_format;

ALTER TABLE public.workspace_folders
  ADD CONSTRAINT workspace_folders_name_format CHECK (
    name ~ '^[A-Za-z0-9_][A-Za-z0-9_. -]*(/[A-Za-z0-9_][A-Za-z0-9_. -]*)*$'
  );
