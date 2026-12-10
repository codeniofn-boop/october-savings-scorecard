CREATE TABLE public.quarterly_narratives (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 quarter_start date NOT NULL,
 currency text NOT NULL CHECK (currency IN ('CAD','USD')),
 input_data jsonb NOT NULL,
 report jsonb NOT NULL,
 source text NOT NULL CHECK (source IN ('ai','template')),
 is_sample boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,quarter_start,currency)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quarterly_narratives TO authenticated;
GRANT ALL ON public.quarterly_narratives TO service_role;
ALTER TABLE public.quarterly_narratives ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own quarterly narratives" ON public.quarterly_narratives FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Create own quarterly narratives" ON public.quarterly_narratives FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Update own quarterly narratives" ON public.quarterly_narratives FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Delete own quarterly narratives" ON public.quarterly_narratives FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE FUNCTION public.touch_quarterly_narrative() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER touch_quarterly_narrative BEFORE UPDATE ON public.quarterly_narratives FOR EACH ROW EXECUTE FUNCTION public.touch_quarterly_narrative();