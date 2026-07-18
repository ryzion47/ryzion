
CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'Crew',
  city TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','on_leave')),
  load_pct INT NOT NULL DEFAULT 0 CHECK (load_pct BETWEEN 0 AND 100),
  jobs_count INT NOT NULL DEFAULT 0,
  rating NUMERIC(3,1) DEFAULT 0,
  base_salary NUMERIC(12,2) DEFAULT 0,
  tint TEXT DEFAULT 'from-violet-400 to-indigo-300',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage team members" ON public.team_members
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE TRIGGER team_members_touch_updated_at
  BEFORE UPDATE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE INDEX team_members_owner_idx ON public.team_members(owner_id);


CREATE TABLE public.team_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  day DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present','absent','leave','half_day')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, day)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_attendance TO authenticated;
GRANT ALL ON public.team_attendance TO service_role;

ALTER TABLE public.team_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage attendance" ON public.team_attendance
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE INDEX team_attendance_owner_day_idx ON public.team_attendance(owner_id, day);
