-- Add paw_coins column to public.profiles for Duolingo-style Cat Paw Coin rewards
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS paw_coins INTEGER NOT NULL DEFAULT 0;
