ALTER TABLE public.transactions DROP CONSTRAINT transactions_currency_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_currency_check CHECK (currency IN ('USD', 'CAD'));

ALTER TABLE public.goals DROP CONSTRAINT goals_currency_check;
ALTER TABLE public.goals ADD CONSTRAINT goals_currency_check CHECK (currency IN ('USD', 'CAD'));
ALTER TABLE public.goals DROP CONSTRAINT goals_user_id_key;
ALTER TABLE public.goals ADD CONSTRAINT goals_user_id_currency_key UNIQUE (user_id, currency);

ALTER TABLE public.commitments DROP CONSTRAINT commitments_difficulty_check;
ALTER TABLE public.commitments ADD CONSTRAINT commitments_difficulty_check CHECK (difficulty IN ('Easy', 'Moderate', 'Hard'));
ALTER TABLE public.commitments ADD COLUMN merchant TEXT;
ALTER TABLE public.commitments ADD COLUMN strategy TEXT;
ALTER TABLE public.commitments ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE public.commitments ADD COLUMN confidence TEXT;
ALTER TABLE public.commitments ADD CONSTRAINT commitments_currency_check CHECK (currency IN ('USD', 'CAD'));
ALTER TABLE public.commitments ADD CONSTRAINT commitments_strategy_check CHECK (strategy IS NULL OR strategy IN ('cancel', 'reduce', 'switch-store', 'switch-plan', 'negotiate', 'loyalty', 'avoid-fees', 'timing-bulk'));
ALTER TABLE public.commitments ADD CONSTRAINT commitments_confidence_check CHECK (confidence IS NULL OR confidence IN ('exact', 'published price', 'estimate range'));

CREATE TABLE public.suggestion_reviews (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  suggestion_key TEXT NOT NULL,
  quarter_start DATE NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'CAD')),
  dismissed BOOLEAN NOT NULL DEFAULT false,
  target_value BIGINT CHECK (target_value IS NULL OR target_value >= 0),
  actual_price_cents BIGINT CHECK (actual_price_cents IS NULL OR actual_price_cents >= 0),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (user_id, suggestion_key, quarter_start, currency)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suggestion_reviews TO authenticated;
GRANT ALL ON public.suggestion_reviews TO service_role;
ALTER TABLE public.suggestion_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own suggestion reviews" ON public.suggestion_reviews
FOR ALL TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE TRIGGER update_suggestion_reviews_updated_at BEFORE UPDATE ON public.suggestion_reviews
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();