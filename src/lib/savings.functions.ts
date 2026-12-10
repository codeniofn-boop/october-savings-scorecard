import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Database } from '@/integrations/supabase/types';
import { categories, maskSensitive, type Category, type Commitment, type Goal, type Transaction } from '@/domain/engine';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const moneySchema = z.number().int().safe();
const categorySchema = z.enum(categories);
const transactionSchema = z.object({
  id: z.string().min(1).max(500),
  date: dateSchema,
  merchant: z.string().min(1).max(250),
  description: z.string().min(1).max(400),
  amount: moneySchema,
  category: categorySchema,
  excluded: z.boolean(),
  sample: z.boolean(),
});
const goalSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amount: moneySchema.positive(),
  date: dateSchema,
  income: moneySchema.positive().nullable(),
  startingSavings: moneySchema.nonnegative(),
});
const commitmentSchema = z.object({
  id: z.string().min(1).max(100),
  category: categorySchema,
  title: z.string().max(160),
  description: z.string().max(500),
  baseline: moneySchema.nonnegative(),
  target: moneySchema.nonnegative(),
  savings: moneySchema.nonnegative(),
  difficulty: z.enum(['Easy', 'Moderate']),
  metric: z.enum(['count', 'spend']),
  startedMonth: z.string().regex(/^\d{4}-\d{2}$/),
});
const scorecardSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  goal: goalSchema,
  saved: moneySchema,
  cumulative: moneySchema,
  projected: dateSchema.nullable(),
  adjustment: z.string().max(1000),
  results: z.array(commitmentSchema.extend({
    actual: moneySchema.nonnegative(),
    status: z.enum(['met', 'partly met', 'missed']),
  })).max(3),
});

export type ScorecardResult = z.infer<typeof scorecardSchema>['results'][number];
export interface SavedScorecard {
  month: string;
  saved: number;
  cumulative: number;
  projected: string | null;
  adjustment: string;
  results: ScorecardResult[];
}
export interface SavedWorkspace {
  transactions: Transaction[];
  goal: Goal | null;
  commitments: Commitment[];
  rules: Record<string, Category>;
  scorecards: SavedScorecard[];
}

type Client = SupabaseClient<Database>;

async function ensureGoal(supabase: Client, userId: string, goal: Goal) {
  const { data, error } = await supabase.from('goals').upsert({
    user_id: userId,
    name: goal.name,
    target_amount_cents: goal.amount,
    target_date: goal.date,
    income_override_cents: goal.income,
    starting_savings_cents: goal.startingSavings,
    currency: 'USD',
  }, { onConflict: 'user_id' }).select('id').single();
  if (error || !data) throw new Error('Your savings goal could not be saved.');
  return data.id;
}

async function readWorkspace(supabase: Client, userId: string): Promise<SavedWorkspace> {
  const [transactionsResult, goalResult, commitmentsResult, rulesResult, scorecardsResult] = await Promise.all([
    supabase.from('transactions').select('*').eq('user_id', userId).order('transaction_date').range(0, 9999),
    supabase.from('goals').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('commitments').select('*').eq('user_id', userId).eq('active', true).order('created_at').limit(3),
    supabase.from('merchant_rules').select('normalized_merchant, category').eq('user_id', userId).limit(1000),
    supabase.from('scorecards').select('*').eq('user_id', userId).order('month', { ascending: false }).limit(24),
  ]);
  const failure = transactionsResult.error ?? goalResult.error ?? commitmentsResult.error ?? rulesResult.error ?? scorecardsResult.error;
  if (failure) throw new Error('Your saved workspace could not be loaded.');
  return {
    transactions: (transactionsResult.data ?? []).map(row => ({
      id: row.fingerprint,
      date: row.transaction_date,
      merchant: row.merchant,
      description: row.description,
      amount: Number(row.amount_cents),
      category: row.category as Category,
      excluded: row.excluded,
      sample: row.is_sample,
    })),
    goal: goalResult.data ? {
      name: goalResult.data.name,
      amount: Number(goalResult.data.target_amount_cents),
      date: goalResult.data.target_date,
      income: goalResult.data.income_override_cents === null ? null : Number(goalResult.data.income_override_cents),
      startingSavings: Number(goalResult.data.starting_savings_cents),
    } : null,
    commitments: (commitmentsResult.data ?? []).map(row => ({
      id: row.commitment_key,
      category: row.category as Category,
      title: row.title,
      description: row.description,
      baseline: Number(row.baseline_value),
      target: Number(row.target_value),
      savings: Number(row.estimated_savings_cents),
      difficulty: row.difficulty as Commitment['difficulty'],
      metric: row.metric as Commitment['metric'],
      startedMonth: row.started_month.slice(0, 7),
    })),
    rules: Object.fromEntries((rulesResult.data ?? []).map(row => [row.normalized_merchant, row.category as Category])),
    scorecards: (scorecardsResult.data ?? []).map(row => ({
      month: row.month.slice(0, 7),
      saved: Number(row.saved_cents),
      cumulative: Number(row.cumulative_savings_cents),
      projected: row.projected_date,
      adjustment: row.adjustment,
      results: row.commitment_results as unknown as ScorecardResult[],
    })),
  };
}

export const loadWorkspaceFn = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => readWorkspace(context.supabase, context.userId));

export const saveTransactionsFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ transactions: z.array(transactionSchema).min(1).max(5000), sourceFormat: z.enum(['csv', 'pdf', 'sample']) }))
  .handler(async ({ data, context }) => {
    const dates = data.transactions.map(t => t.date).sort();
    const { error: importError } = await context.supabase.from('imports').insert({
      user_id: context.userId,
      start_date: dates[0]!,
      end_date: dates.at(-1)!,
      source_format: data.sourceFormat,
      is_sample: data.sourceFormat === 'sample',
    });
    if (importError) throw new Error('The statement summary could not be saved.');
    const { error } = await context.supabase.from('transactions').upsert(data.transactions.map(t => ({
      user_id: context.userId,
      fingerprint: t.id,
      transaction_date: t.date,
      merchant: maskSensitive(t.merchant),
      description: maskSensitive(t.description),
      amount_cents: t.amount,
      currency: 'USD',
      category: t.category,
      excluded: t.excluded,
      is_sample: t.sample,
    })), { onConflict: 'user_id,fingerprint', ignoreDuplicates: true });
    if (error) throw new Error('Your transactions could not be saved.');
    return { ok: true };
  });

export const saveGoalFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(goalSchema)
  .handler(async ({ data, context }) => ({ id: await ensureGoal(context.supabase, context.userId, data) }));

export const saveMerchantRuleFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ merchant: z.string().min(1).max(250), category: categorySchema }))
  .handler(async ({ data, context }) => {
    const { error: ruleError } = await context.supabase.from('merchant_rules').upsert({
      user_id: context.userId,
      normalized_merchant: data.merchant,
      category: data.category,
    }, { onConflict: 'user_id,normalized_merchant' });
    if (ruleError) throw new Error('The merchant correction could not be saved.');
    const { error } = await context.supabase.from('transactions').update({ category: data.category })
      .eq('user_id', context.userId).eq('merchant', data.merchant);
    if (error) throw new Error('Existing transactions could not be updated.');
    return { ok: true };
  });

export const setCommitmentFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ commitment: commitmentSchema, selected: z.boolean(), goal: goalSchema }))
  .handler(async ({ data, context }) => {
    const goalId = await ensureGoal(context.supabase, context.userId, data.goal);
    if (!data.selected) {
      const { error } = await context.supabase.from('commitments').delete().eq('user_id', context.userId)
        .eq('goal_id', goalId).eq('commitment_key', data.commitment.id);
      if (error) throw new Error('The commitment could not be removed.');
      return { ok: true };
    }
    const c = data.commitment;
    const { error } = await context.supabase.from('commitments').upsert({
      user_id: context.userId,
      goal_id: goalId,
      commitment_key: c.id,
      category: c.category,
      title: c.title,
      description: c.description,
      baseline_value: c.baseline,
      target_value: c.target,
      estimated_savings_cents: c.savings,
      difficulty: c.difficulty,
      metric: c.metric,
      started_month: `${c.startedMonth}-01`,
      active: true,
    }, { onConflict: 'user_id,goal_id,commitment_key' });
    if (error) throw new Error('The commitment could not be saved.');
    return { ok: true };
  });

export const saveScorecardFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(scorecardSchema)
  .handler(async ({ data, context }) => {
    const goalId = await ensureGoal(context.supabase, context.userId, data.goal);
    const { error } = await context.supabase.from('scorecards').upsert({
      user_id: context.userId,
      goal_id: goalId,
      month: `${data.month}-01`,
      commitment_results: data.results,
      saved_cents: data.saved,
      cumulative_savings_cents: data.cumulative,
      projected_date: data.projected,
      adjustment: data.adjustment,
    }, { onConflict: 'user_id,goal_id,month' });
    if (error) throw new Error('The monthly scorecard could not be saved.');
    return { ok: true };
  });

export const clearSamplesFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [transactions, imports, commitments, scorecards] = await Promise.all([
      context.supabase.from('transactions').delete().eq('user_id', context.userId).eq('is_sample', true),
      context.supabase.from('imports').delete().eq('user_id', context.userId).eq('is_sample', true),
      context.supabase.from('commitments').delete().eq('user_id', context.userId),
      context.supabase.from('scorecards').delete().eq('user_id', context.userId),
    ]);
    if (transactions.error ?? imports.error ?? commitments.error ?? scorecards.error) throw new Error('Sample records could not be cleared.');
    return { ok: true };
  });

export const clearWorkspaceFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [transactions, imports, rules, goals] = await Promise.all([
      context.supabase.from('transactions').delete().eq('user_id', context.userId),
      context.supabase.from('imports').delete().eq('user_id', context.userId),
      context.supabase.from('merchant_rules').delete().eq('user_id', context.userId),
      context.supabase.from('goals').delete().eq('user_id', context.userId),
    ]);
    if (transactions.error ?? imports.error ?? rules.error ?? goals.error) throw new Error('Your workspace could not be cleared.');
    return { ok: true };
  });
