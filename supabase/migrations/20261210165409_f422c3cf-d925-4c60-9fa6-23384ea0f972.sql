CREATE TABLE public.money_profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  home_area text CHECK (home_area IS NULL OR char_length(home_area) <= 120),
  second_area text CHECK (second_area IS NULL OR char_length(second_area) <= 120),
  trips jsonb NOT NULL DEFAULT '[]'::jsonb,
  habits jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  rounded_location jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.money_profiles TO authenticated;
GRANT ALL ON public.money_profiles TO service_role;
ALTER TABLE public.money_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their money profile" ON public.money_profiles FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE TRIGGER update_money_profiles_updated_at BEFORE UPDATE ON public.money_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();