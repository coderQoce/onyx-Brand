-- Storefront configuration is intentionally public (the API exposes it to
-- customers). Staff records remain private to their own authenticated user.
GRANT SELECT ON TABLE public.admin_settings TO anon, authenticated;
CREATE POLICY "Storefront settings are readable by visitors"
  ON public.admin_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT SELECT ON TABLE public.staff_members TO authenticated;
CREATE POLICY "Staff can read their own membership"
  ON public.staff_members
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));
