DROP POLICY "Owner can read workspace files" ON public.workspace_files;
DROP POLICY "Owner can create workspace files" ON public.workspace_files;
DROP POLICY "Owner can update workspace files" ON public.workspace_files;
DROP POLICY "Owner can delete workspace files" ON public.workspace_files;

CREATE POLICY "Owner can read workspace files"
  ON public.workspace_files FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    AND (select auth.jwt() ->> 'email') = 'lawandata14@gmail.com'
  );

CREATE POLICY "Owner can create workspace files"
  ON public.workspace_files FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND (select auth.jwt() ->> 'email') = 'lawandata14@gmail.com'
  );

CREATE POLICY "Owner can update workspace files"
  ON public.workspace_files FOR UPDATE TO authenticated
  USING (
    user_id = (select auth.uid())
    AND (select auth.jwt() ->> 'email') = 'lawandata14@gmail.com'
  )
  WITH CHECK (
    user_id = (select auth.uid())
    AND (select auth.jwt() ->> 'email') = 'lawandata14@gmail.com'
  );

CREATE POLICY "Owner can delete workspace files"
  ON public.workspace_files FOR DELETE TO authenticated
  USING (
    user_id = (select auth.uid())
    AND (select auth.jwt() ->> 'email') = 'lawandata14@gmail.com'
  );
