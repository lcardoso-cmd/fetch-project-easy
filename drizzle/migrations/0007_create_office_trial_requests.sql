CREATE TABLE public.office_trial_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  office text,
  reviewed_at timestamptz,
  CONSTRAINT office_trial_requests_name_length CHECK (char_length(name) BETWEEN 2 AND 100),
  CONSTRAINT office_trial_requests_email_length CHECK (char_length(email) <= 254),
  CONSTRAINT office_trial_requests_office_length CHECK (office IS NULL OR char_length(office) <= 120)
);

REVOKE ALL PRIVILEGES ON TABLE public.office_trial_requests FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.office_trial_requests FROM anon;
REVOKE ALL PRIVILEGES ON TABLE public.office_trial_requests FROM authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.office_trial_requests TO service_role;

ALTER TABLE public.office_trial_requests ENABLE ROW LEVEL SECURITY;