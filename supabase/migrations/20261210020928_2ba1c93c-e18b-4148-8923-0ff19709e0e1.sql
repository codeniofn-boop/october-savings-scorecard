CREATE TABLE public.imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  source_format text NOT NULL CHECK (source_format IN ('csv', 'pdf', 'sample')),
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imports TO authenticated;
GRANT ALL ON public.imports TO service_role;
ALTER TABLE public.imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own imports" ON public.imports FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE INDEX imports_user_id_idx ON public.imports (user_id);

CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  fingerprint text NOT NULL,
  transaction_date date NOT NULL,
  merchant text NOT NULL,
  description text NOT NULL,
  amount_cents bigint NOT NULL,
  currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  category text NOT NULL CHECK (category IN ('housing', 'groceries', 'dining', 'transport', 'subscriptions', 'shopping', 'utilities', 'health', 'entertainment', 'travel', 'fees', 'income', 'other')),
  excluded boolean NOT NULL DEFAULT false,
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, fingerprint)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;
GRANT ALL ON public.transactions TO service_role;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own transactions" ON public.transactions FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE INDEX transactions_user_date_idx ON public.transactions (user_id, transaction_date);

CREATE TABLE public.merchant_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  normalized_merchant text NOT NULL,
  category text NOT NULL CHECK (category IN ('housing', 'groceries', 'dining', 'transport', 'subscriptions', 'shopping', 'utilities', 'health', 'entertainment', 'travel', 'fees', 'income', 'other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, normalized_merchant)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.merchant_rules TO authenticated;
GRANT ALL ON public.merchant_rules TO service_role;
ALTER TABLE public.merchant_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own merchant rules" ON public.merchant_rules FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE INDEX merchant_rules_user_id_idx ON public.merchant_rules (user_id);

CREATE TABLE public.goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_amount_cents bigint NOT NULL CHECK (target_amount_cents > 0),
  target_date date NOT NULL,
  income_override_cents bigint CHECK (income_override_cents IS NULL OR income_override_cents > 0),
  starting_savings_cents bigint NOT NULL DEFAULT 0 CHECK (starting_savings_cents >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goals TO authenticated;
GRANT ALL ON public.goals TO service_role;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own goal" ON public.goals FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE INDEX goals_user_id_idx ON public.goals (user_id);

CREATE TABLE public.commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  goal_id uuid NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  commitment_key text NOT NULL,
  category text NOT NULL CHECK (category IN ('housing', 'groceries', 'dining', 'transport', 'subscriptions', 'shopping', 'utilities', 'health', 'entertainment', 'travel', 'fees', 'income', 'other')),
  title text NOT NULL,
  description text NOT NULL,
  baseline_value bigint NOT NULL,
  target_value bigint NOT NULL,
  estimated_savings_cents bigint NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('Easy', 'Moderate')),
  metric text NOT NULL CHECK (metric IN ('count', 'spend')),
  started_month date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, goal_id, commitment_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commitments TO authenticated;
GRANT ALL ON public.commitments TO service_role;
ALTER TABLE public.commitments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage commitments for their own goal" ON public.commitments FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.goals WHERE goals.id = commitments.goal_id AND goals.user_id = (select auth.uid())))
  WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.goals WHERE goals.id = commitments.goal_id AND goals.user_id = (select auth.uid())));
CREATE INDEX commitments_user_goal_idx ON public.commitments (user_id, goal_id);

CREATE TABLE public.scorecards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  goal_id uuid NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  month date NOT NULL,
  commitment_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  saved_cents bigint NOT NULL,
  cumulative_savings_cents bigint NOT NULL,
  projected_date date,
  adjustment text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, goal_id, month)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scorecards TO authenticated;
GRANT ALL ON public.scorecards TO service_role;
ALTER TABLE public.scorecards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage scorecards for their own goal" ON public.scorecards FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.goals WHERE goals.id = scorecards.goal_id AND goals.user_id = (select auth.uid())))
  WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.goals WHERE goals.id = scorecards.goal_id AND goals.user_id = (select auth.uid())));
CREATE INDEX scorecards_user_goal_month_idx ON public.scorecards (user_id, goal_id, month);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_imports_updated_at BEFORE UPDATE ON public.imports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_transactions_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_merchant_rules_updated_at BEFORE UPDATE ON public.merchant_rules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_goals_updated_at BEFORE UPDATE ON public.goals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_commitments_updated_at BEFORE UPDATE ON public.commitments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_scorecards_updated_at BEFORE UPDATE ON public.scorecards FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();