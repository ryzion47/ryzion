
-- STUDIOS
CREATE TABLE public.studios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_email text,
  plan text NOT NULL DEFAULT 'Creator',
  status text NOT NULL DEFAULT 'Active',
  mrr numeric NOT NULL DEFAULT 0,
  storage_gb numeric NOT NULL DEFAULT 0,
  users_count int NOT NULL DEFAULT 1,
  health int NOT NULL DEFAULT 90,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studios TO authenticated;
GRANT ALL ON public.studios TO service_role;
ALTER TABLE public.studios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all studios" ON public.studios FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- SUBSCRIPTIONS
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid REFERENCES public.studios(id) ON DELETE CASCADE,
  plan text NOT NULL,
  status text NOT NULL DEFAULT 'Active',
  amount numeric NOT NULL DEFAULT 0,
  renews_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all subs" ON public.subscriptions FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- COUPONS
CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  percent_off int NOT NULL DEFAULT 10,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  redemptions int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated;
GRANT ALL ON public.coupons TO service_role;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all coupons" ON public.coupons FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- TEMPLATES
CREATE TABLE public.templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Wedding',
  published boolean NOT NULL DEFAULT false,
  uses int NOT NULL DEFAULT 0,
  preview_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.templates TO authenticated;
GRANT ALL ON public.templates TO service_role;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all templates" ON public.templates FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- DOMAINS
CREATE TABLE public.domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid REFERENCES public.studios(id) ON DELETE CASCADE,
  domain text NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  ssl boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.domains TO authenticated;
GRANT ALL ON public.domains TO service_role;
ALTER TABLE public.domains ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all domains" ON public.domains FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- SUPPORT
CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid REFERENCES public.studios(id) ON DELETE SET NULL,
  requester_email text,
  subject text NOT NULL,
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'open',
  body text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO authenticated;
GRANT ALL ON public.support_tickets TO service_role;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all tickets" ON public.support_tickets FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER t_studios_upd BEFORE UPDATE ON public.studios FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_subs_upd BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_coup_upd BEFORE UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_tmpl_upd BEFORE UPDATE ON public.templates FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_dom_upd BEFORE UPDATE ON public.domains FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_tick_upd BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- SEED
INSERT INTO public.studios (name, owner_email, plan, status, mrr, storage_gb, users_count, health) VALUES
('Lens & Light Studios','studio@demo.com','Pro','Active',28000,42.3,12,94),
('Kriya Studios','ravi@kriya.co','Enterprise','Active',120000,318.2,42,98),
('Frame & Feather','owner@frameandfeather.in','Pro','Active',28000,88.4,12,91),
('Vermilion House','neha@vermilion.in','Creator','Trial',8400,12.1,4,74),
('Studio Aether','aether@studios.co','Creator','Active',8400,6.8,3,88),
('Beloved Frames','beloved@studios.co','Enterprise','Overdue',120000,412.7,28,62);

INSERT INTO public.subscriptions (studio_id, plan, status, amount, renews_at)
SELECT id, plan, CASE status WHEN 'Overdue' THEN 'past_due' WHEN 'Trial' THEN 'trialing' ELSE 'active' END, mrr, now() + interval '30 days' FROM public.studios;

INSERT INTO public.coupons (code, percent_off, active, expires_at, redemptions) VALUES
('LAUNCH50', 50, true, now() + interval '30 days', 142),
('WEDDING20', 20, true, now() + interval '90 days', 58),
('DIWALI30', 30, false, now() - interval '10 days', 214),
('CREATOR10', 10, true, null, 23);

INSERT INTO public.templates (name, category, published, uses, preview_url) VALUES
('Ivory Bloom', 'Wedding', true, 428, 'https://ryzion.app/t/ivory-bloom'),
('Midnight Vows', 'Wedding', true, 312, 'https://ryzion.app/t/midnight-vows'),
('Coastal Sangeet', 'Sangeet', true, 187, 'https://ryzion.app/t/coastal-sangeet'),
('Regal Baraat', 'Wedding', false, 0, null),
('Minimal Save-the-date', 'STD', true, 522, 'https://ryzion.app/t/minimal-std');

INSERT INTO public.domains (studio_id, domain, verified, ssl)
SELECT id, lower(replace(name,' ','')) || '.ryzion.app', true, true FROM public.studios;

INSERT INTO public.domains (studio_id, domain, verified, ssl)
SELECT id, 'www.' || lower(replace(name,' ','')) || '.com', false, false FROM public.studios LIMIT 3;

INSERT INTO public.support_tickets (studio_id, requester_email, subject, priority, status, body)
SELECT s.id, s.owner_email,
  (ARRAY['Payment failed on renewal','R2 upload keeps timing out','Custom domain not verifying','Need to change primary owner','Bulk restore deleted album'])[1 + (random()*4)::int],
  (ARRAY['low','normal','high','urgent'])[1 + (random()*3)::int],
  (ARRAY['open','pending','open','resolved'])[1 + (random()*3)::int],
  'Auto-generated seed ticket for demo.'
FROM public.studios s, generate_series(1,2);
