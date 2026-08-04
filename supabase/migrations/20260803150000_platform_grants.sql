-- Migration: Platform administration table grants for authenticated and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchases TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_ledgers TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_history TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.impersonation_logs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_module_permissions TO authenticated, service_role;
