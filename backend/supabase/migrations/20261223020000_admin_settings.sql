CREATE TABLE public.admin_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  config jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object'),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_settings (id, config)
VALUES (
  true,
  '{
    "store": {
      "storeName": "ONYX",
      "contactEmail": "",
      "phone": "",
      "address": "",
      "logoUrl": "",
      "socialLinks": {"instagram": "", "facebook": "", "tiktok": ""},
      "footerText": ""
    },
    "shipping": {
      "countries": ["US"],
      "rates": [{"country": "US", "label": "Standard", "rate": 0}],
      "freeShippingThreshold": 100,
      "deliveryEstimate": {"minDays": 3, "maxDays": 7}
    },
    "tax": {
      "currency": "USD",
      "rules": []
    },
    "maintenance": {
      "enabled": false,
      "message": "We will be back shortly."
    }
  }'::jsonb
);

CREATE TABLE public.admin_email_templates (
  id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{0,49}$'),
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 20000),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_email_templates (id, subject, body)
VALUES
  ('order_confirmation', 'Your ONYX order is confirmed', 'Hello {{customer_name}},\n\nThank you for your order {{order_id}}.'),
  ('shipping_update', 'Your ONYX order has shipped', 'Hello {{customer_name}},\n\nYour order {{order_id}} is on its way.'),
  ('password_reset', 'Reset your ONYX password', 'Use the password reset link sent by Supabase Auth to choose a new password.');

CREATE TABLE public.staff_members (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = btrim(email) AND email <> ''),
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'fulfilment', 'support')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('active', 'invited', 'revoked')),
  invited_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX staff_members_email_unique_idx
  ON public.staff_members (lower(email));
CREATE INDEX staff_members_role_status_idx
  ON public.staff_members (role, status);

INSERT INTO public.staff_members (user_id, email, role, status)
SELECT profiles.id, lower(auth_users.email), 'owner', 'active'
FROM public.profiles AS profiles
JOIN auth.users AS auth_users ON auth_users.id = profiles.id
WHERE profiles.is_admin AND auth_users.email IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE public.admin_activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX admin_activity_log_created_at_idx
  ON public.admin_activity_log (created_at DESC);

ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.admin_settings,
  public.admin_email_templates,
  public.staff_members,
  public.admin_activity_log
FROM PUBLIC, anon, authenticated;

GRANT ALL PRIVILEGES ON TABLE
  public.admin_settings,
  public.admin_email_templates,
  public.staff_members,
  public.admin_activity_log
TO service_role;
