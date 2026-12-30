-- KAIZEN v4.0: Strava-Style Club Feed, Duolingo-Style Weekly Leagues & Lifestyle Plans
-- Matched cleanly to KAIZEN's live public.profiles schema (user_id + full_name)

-- 1. Add League, XP, Streak, Lifestyle Plan & Privacy toggle to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS league TEXT NOT NULL DEFAULT 'Bronze',
  ADD COLUMN IF NOT EXISTS weekly_xp INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS streak INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lifestyle_plan TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS share_activity BOOLEAN NOT NULL DEFAULT true;

-- 2. Strava-style Community Activity Feed
CREATE TABLE IF NOT EXISTS public.community_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  activity_type TEXT NOT NULL, -- 'workout' | 'steps' | 'streak' | 'protein_goal'
  title TEXT NOT NULL,
  subtitle TEXT,
  xp_earned INTEGER NOT NULL DEFAULT 10,
  kudos_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_activities_created
  ON public.community_activities (created_at DESC);

CREATE TABLE IF NOT EXISTS public.activity_kudos (
  activity_id UUID NOT NULL REFERENCES public.community_activities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_nudges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Strict RLS (authenticated users can view public feed, only write their own)
ALTER TABLE public.community_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_kudos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_nudges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feed_read_auth" ON public.community_activities;
CREATE POLICY "feed_read_auth" ON public.community_activities
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "feed_insert_own" ON public.community_activities;
CREATE POLICY "feed_insert_own" ON public.community_activities
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "kudos_read_auth" ON public.activity_kudos;
CREATE POLICY "kudos_read_auth" ON public.activity_kudos
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "kudos_manage_own" ON public.activity_kudos;
CREATE POLICY "kudos_manage_own" ON public.activity_kudos
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "nudges_read_involved" ON public.community_nudges;
CREATE POLICY "nudges_read_involved" ON public.community_nudges
  FOR SELECT TO authenticated USING (auth.uid() = to_user_id OR auth.uid() = from_user_id);

DROP POLICY IF EXISTS "nudges_insert_own" ON public.community_nudges;
CREATE POLICY "nudges_insert_own" ON public.community_nudges
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = from_user_id);

-- 4. Privacy-safe Leaderboard RPC (never exposes email, weight, or private logs)
CREATE OR REPLACE FUNCTION public.get_league_leaderboard()
RETURNS TABLE (
  user_id UUID,
  display_name TEXT,
  league TEXT,
  weekly_xp INTEGER,
  streak INTEGER,
  lifestyle_plan TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.user_id AS user_id,
    COALESCE(NULLIF(trim(p.full_name), ''), 'KAIZEN Athlete') AS display_name,
    p.league,
    p.weekly_xp,
    COALESCE(p.streak, 0) AS streak,
    p.lifestyle_plan
  FROM public.profiles p
  WHERE p.share_activity = true
  ORDER BY p.weekly_xp DESC, COALESCE(p.streak, 0) DESC
  LIMIT 50;
$$;

-- 5. Atomic Kudos Toggle RPC
CREATE OR REPLACE FUNCTION public.toggle_kudos(p_activity_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exists BOOLEAN;
  v_count INTEGER;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.activity_kudos
    WHERE activity_id = p_activity_id AND user_id = auth.uid()
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.activity_kudos
    WHERE activity_id = p_activity_id AND user_id = auth.uid();
  ELSE
    INSERT INTO public.activity_kudos (activity_id, user_id)
    VALUES (p_activity_id, auth.uid())
    ON CONFLICT (activity_id, user_id) DO NOTHING;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_count
  FROM public.activity_kudos
  WHERE activity_id = p_activity_id;

  UPDATE public.community_activities
  SET kudos_count = v_count
  WHERE id = p_activity_id;

  RETURN v_count;
END;
$$;
