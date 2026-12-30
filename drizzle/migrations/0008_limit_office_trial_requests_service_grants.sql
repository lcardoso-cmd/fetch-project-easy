REVOKE ALL PRIVILEGES ON TABLE public.office_trial_requests FROM service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.office_trial_requests TO service_role;