
REVOKE ALL ON FUNCTION public.enqueue_derivative_jobs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_derivative_jobs(uuid) TO authenticated, service_role;
