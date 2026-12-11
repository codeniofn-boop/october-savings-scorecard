import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Database } from '@/integrations/supabase/types';
import { moneyProfileSchema, type MoneyProfile } from '@/domain/profile';
import { transactionCapError } from '@/domain/limits';
import { categories, currencies, excluded, savedCategory, maskSensitive, normalizeMerchant, type Category, type Commitment, type Currency, type Goal, type Transaction } from '@/domain/engine';

// A real calendar date (no 2026-02-30 or 2026-13-01), and a real month (01-12).
const isCalendarDate = (value: string) => { const d = new Date(`${value}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value; };
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate, 'Not a real date.');
const monthSchema = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);
const moneySchema = z.number().int().safe();
const categorySchema = z.enum(categories);
const currencySchema = z.enum(currencies);
const strategySchema = z.enum(['cancel', 'reduce', 'switch-store', 'switch-plan', 'negotiate', 'loyalty', 'avoid-fees', 'timing-bulk']);
const confidenceSchema = z.enum(['exact', 'published price', 'estimate range']);
const transactionSchema = z.object({
  id: z.string().min(1).max(500),
  date: dateSchema,
  merchant: z.string().min(1).max(250),
  description: z.string().min(1).max(400),
  amount: moneySchema,
  currency: currencySchema,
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
  currency: currencySchema,
});
const commitmentSchema = z.object({
  id: z.string().min(1).max(400),
  category: categorySchema,
  title: z.string().max(160),
  description: z.string().max(1000),
  baseline: moneySchema.nonnegative(),
  target: moneySchema.nonnegative(),
  savings: moneySchema.nonnegative(),
  difficulty: z.enum(['Easy', 'Moderate', 'Hard']),
  metric: z.enum(['count', 'spend']),
  startedMonth: monthSchema,
  currency: currencySchema.optional(),
  merchant: z.string().max(250).optional(),
  strategy: strategySchema.optional(),
  confidence: confidenceSchema.optional(),
  sample: z.boolean().optional(),
});
const scorecardSchema = z.object({
  month: monthSchema,
  goal: goalSchema,
  saved: moneySchema,
  cumulative: moneySchema,
  projected: dateSchema.nullable(),
  adjustment: z.string().max(1000),
  results: z.array(commitmentSchema.extend({
    actual: moneySchema.nonnegative(),
    status: z.enum(['met', 'partly met', 'missed']),
  })).max(4), // up to 3 commitments plus that month's challenge
  sample: z.boolean().optional(),
});
const reviewSchema = z.object({
  suggestionId: z.string().min(1).max(400),
  dismissed: z.boolean().optional(),
  target: moneySchema.nonnegative().optional(),
  actualPrice: moneySchema.nonnegative().optional(),
});

export type ScorecardResult = z.infer<typeof scorecardSchema>['results'][number];
export interface SavedScorecard {
  sample?: boolean;
  currency?: Currency;
  month: string;
  saved: number;
  cumulative: number;
  projected: string | null;
  adjustment: string;
  results: ScorecardResult[];
}
export interface SavedSuggestionReview {
  suggestionId: string;
  quarterStart: string;
  currency: Currency;
  dismissed: boolean;
  target?: number;
  actualPrice?: number;
}
export interface SavedWorkspace {
  transactions: Transaction[];
  goals: Goal[];
  commitments: Commitment[];
  rules: Record<string, Category>;
  scorecards: SavedScorecard[];
  reviews: SavedSuggestionReview[];
  profile: MoneyProfile | null;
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
    currency: goal.currency,
  }, { onConflict: 'user_id,currency' }).select('id').single();
  if (error || !data) throw new Error('Your savings goal could not be saved.');
  return data.id;
}

const pageSize = 1000;
/** The database returns at most 1,000 rows per request, so read page by page; long histories then load in full. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, maxRows = 100_000): Promise<{ data: T[]; error: unknown }> {
  const data: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const result = await page(from, from + pageSize - 1);
    if (result.error) return { data, error: result.error };
    data.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < pageSize) break;
  }
  return { data, error: null };
}

async function readWorkspace(supabase: Client, userId: string): Promise<SavedWorkspace> {
  const [transactionsResult, goalsResult, commitmentsResult, rulesResult, scorecardsResult, reviewsResult, profileResult] = await Promise.all([
    allRows((from, to) => supabase.from('transactions').select('*').eq('user_id', userId).order('transaction_date').order('fingerprint').range(from, to)),
    supabase.from('goals').select('*').eq('user_id', userId).limit(2),
    supabase.from('commitments').select('*').eq('user_id', userId).eq('active', true).order('created_at').limit(6),
    supabase.from('merchant_rules').select('normalized_merchant, category').eq('user_id', userId).limit(1000),
    supabase.from('scorecards').select('*').eq('user_id', userId).order('month', { ascending: false }).limit(24),
    supabase.from('suggestion_reviews').select('*').eq('user_id', userId).order('updated_at', { ascending: false }).limit(1000),
    supabase.from('money_profiles').select('home_area, second_area, trips, habits, answers, rounded_location').eq('user_id', userId).maybeSingle(),
  ]);
  const failure = transactionsResult.error ?? goalsResult.error ?? commitmentsResult.error ?? rulesResult.error ?? scorecardsResult.error ?? reviewsResult.error ?? profileResult.error;
  if (failure) throw new Error('Your saved workspace could not be loaded.');
  return {
    transactions: (transactionsResult.data ?? []).map(row => ({
      id: row.fingerprint,
      date: row.transaction_date,
      // Re-clean saved rows so older imports group with the current merchant names.
      merchant: normalizeMerchant(row.description) || row.merchant,
      description: row.description,
      amount: Number(row.amount_cents),
      currency: row.currency as Currency,
      category: savedCategory(row.description, Number(row.amount_cents), row.category as Category),
      // Re-check on load so older imports follow the current rule (e-Transfers to people now count as spending).
      excluded: excluded(row.description),
      sample: row.is_sample,
    })),
    goals: (goalsResult.data ?? []).map(row => ({
      name: row.name,
      amount: Number(row.target_amount_cents),
      date: row.target_date,
      income: row.income_override_cents === null ? null : Number(row.income_override_cents),
      startingSavings: Number(row.starting_savings_cents),
      currency: row.currency as Currency,
    })),
    commitments: (commitmentsResult.data ?? []).map(row => ({
      sample: row.is_sample,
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
      currency: row.currency as Currency,
      ...(row.merchant ? { merchant: row.merchant } : {}),
      ...(row.strategy ? { strategy: row.strategy as NonNullable<Commitment['strategy']> } : {}),
      ...(row.confidence ? { confidence: row.confidence as NonNullable<Commitment['confidence']> } : {}),
    })),
    rules: Object.fromEntries((rulesResult.data ?? []).map(row => [normalizeMerchant(row.normalized_merchant) || row.normalized_merchant, row.category as Category])),
    scorecards: (scorecardsResult.data ?? []).map(row => ({
      sample: row.is_sample,
      currency: (goalsResult.data ?? []).find(goal => goal.id === row.goal_id)?.currency as Currency ?? 'CAD',
      month: row.month.slice(0, 7),
      saved: Number(row.saved_cents),
      cumulative: Number(row.cumulative_savings_cents),
      projected: row.projected_date,
      adjustment: row.adjustment,
      results: row.commitment_results as unknown as ScorecardResult[],
    })),
    reviews: (reviewsResult.data ?? []).map(row => ({
      suggestionId: row.suggestion_key,
      quarterStart: row.quarter_start,
      currency: row.currency as Currency,
      dismissed: row.dismissed,
      ...(row.target_value === null ? {} : { target: Number(row.target_value) }),
      ...(row.actual_price_cents === null ? {} : { actualPrice: Number(row.actual_price_cents) }),
    })),
    profile: profileResult.data ? readProfile(profileResult.data) : null,
  };
}

function readProfile(row: { home_area: string | null; second_area: string | null; trips: unknown; habits: unknown; answers: unknown; rounded_location: unknown }): MoneyProfile | null {
  const parsed = moneyProfileSchema.safeParse({ homeArea: row.home_area, secondArea: row.second_area, trips: row.trips, habits: row.habits, answers: row.answers, roundedLocation: row.rounded_location });
  return parsed.success ? parsed.data : null;
}

// Only the validated profile summary is saved; raw statements never reach this table.
export const saveProfileFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(moneyProfileSchema)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from('money_profiles').upsert({
      user_id: context.userId, home_area: data.homeArea, second_area: data.secondArea,
      trips: data.trips, habits: data.habits, answers: data.answers, rounded_location: data.roundedLocation,
    }, { onConflict: 'user_id' });
    if (error) throw new Error('Your money profile could not be saved.');
    return { ok: true };
  });

export const deleteProfileFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.from('money_profiles').delete().eq('user_id', context.userId);
    if (error) throw new Error('Your money profile could not be deleted.');
    return { ok: true };
  });

export const loadWorkspaceFn = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => readWorkspace(context.supabase, context.userId));

export const saveTransactionsFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ transactions: z.array(transactionSchema).min(1).max(5000), sourceFormat: z.enum(['csv', 'pdf', 'sample']) }))
  .handler(async ({ data, context }) => {
    // Per-account storage cap, checked before anything is written. Two uploads at once can both pass the check.
    const { count: stored, error: countError } = await context.supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', context.userId);
    if (countError) throw new Error('Your transactions could not be saved.');
    const capError = transactionCapError(stored ?? 0, data.transactions.length);
    if (capError) throw new Error(capError);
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
      currency: t.currency,
      category: t.category,
      excluded: t.excluded,
      is_sample: t.sample,
    })), { onConflict: 'user_id,fingerprint', ignoreDuplicates: true });
    if (error) throw new Error('Your transactions could not be saved.');
    return { ok: true };
  });

export const saveGoalFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(goalSchema)
  .handler(async ({ data, context }) => ({ id: await ensureGoal(context.supabase, context.userId, data) }));

export const saveMerchantRuleFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ merchant: z.string().min(1).max(250), category: categorySchema }))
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

export const saveSuggestionReviewFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ quarterStart: dateSchema, currency: currencySchema, review: reviewSchema }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from('suggestion_reviews').upsert({
      user_id: context.userId,
      suggestion_key: data.review.suggestionId,
      quarter_start: data.quarterStart,
      currency: data.currency,
      dismissed: data.review.dismissed ?? false,
      target_value: data.review.target ?? null,
      actual_price_cents: data.review.actualPrice ?? null,
    }, { onConflict: 'user_id,suggestion_key,quarter_start,currency' });
    if (error) throw new Error('Your suggestion changes could not be saved.');
    return { ok: true };
  });

export const setCommitmentFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ commitment: commitmentSchema, selected: z.boolean(), goal: goalSchema }))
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
      merchant: c.merchant ?? null,
      strategy: c.strategy ?? null,
      currency: c.currency ?? data.goal.currency,
      confidence: c.confidence ?? null,
      is_sample: c.sample ?? false,
    }, { onConflict: 'user_id,goal_id,commitment_key' });
    if (error) throw new Error('The commitment could not be saved.');
    return { ok: true };
  });

export const saveScorecardFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(scorecardSchema)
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
      is_sample: data.sample ?? false,
    }, { onConflict: 'user_id,goal_id,month' });
    if (error) throw new Error('Your check-in could not be saved. Please try again in a minute.');
    return { ok: true };
  });

/** Everything stored for the signed-in account, read with their own permissions. Used by Download my data. */
export const exportDataFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [account, transactions, imports, goals, commitments, scorecards, merchantRules, suggestionReviews, savingsReports, moneyProfile] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      allRows((from, to) => supabase.from('transactions').select('*').eq('user_id', userId).order('transaction_date').order('fingerprint').range(from, to)),
      allRows((from, to) => supabase.from('imports').select('*').eq('user_id', userId).order('created_at').range(from, to)),
      supabase.from('goals').select('*').eq('user_id', userId),
      allRows((from, to) => supabase.from('commitments').select('*').eq('user_id', userId).order('created_at').range(from, to)),
      allRows((from, to) => supabase.from('scorecards').select('*').eq('user_id', userId).order('month').range(from, to)),
      allRows((from, to) => supabase.from('merchant_rules').select('*').eq('user_id', userId).order('created_at').range(from, to)),
      allRows((from, to) => supabase.from('suggestion_reviews').select('*').eq('user_id', userId).order('created_at').range(from, to)),
      allRows((from, to) => supabase.from('quarterly_narratives').select('*').eq('user_id', userId).order('quarter_start').range(from, to)),
      supabase.from('money_profiles').select('*').eq('user_id', userId).maybeSingle(),
    ]);
    if (account.error ?? transactions.error ?? imports.error ?? goals.error ?? commitments.error ?? scorecards.error ?? merchantRules.error ?? suggestionReviews.error ?? savingsReports.error ?? moneyProfile.error) throw new Error('Your data could not be downloaded right now. Please try again in a minute.');
    return {
      app: 'Pocketplan',
      exportedAt: new Date().toISOString(),
      account: { id: userId, email: typeof context.claims.email === 'string' ? context.claims.email : null, createdAt: account.data?.created_at ?? null },
      notes: 'Amounts are in cents (1234 = 12.34). Statement files are never stored, so they are not included.',
      transactions: transactions.data,
      imports: imports.data,
      goals: goals.data ?? [],
      commitments: commitments.data,
      scorecards: scorecards.data,
      merchantRules: merchantRules.data,
      suggestionReviews: suggestionReviews.data,
      savingsReports: savingsReports.data,
      moneyProfile: moneyProfile.data ?? null,
    };
  });

// Removes the signed-in account's own transactions by id: one row, or an upload being undone.
export const deleteTransactionsFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ ids: z.array(z.string().min(1).max(300)).min(1).max(5000) }).strip())
  .handler(async ({ data, context }) => {
    const ids = [...new Set(data.ids)];
    // Small batches keep each request's address short enough for the database API.
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await context.supabase.from('transactions').delete().eq('user_id', context.userId).in('fingerprint', ids.slice(i, i + 100));
      if (error) throw new Error('Those transactions could not be removed. Try again in a moment.');
    }
    return { removed: ids.length };
  });

export const clearSamplesFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [transactions, imports, commitments, scorecards, narratives] = await Promise.all([
      context.supabase.from('transactions').delete().eq('user_id', context.userId).eq('is_sample', true),
      context.supabase.from('imports').delete().eq('user_id', context.userId).eq('is_sample', true),
      context.supabase.from('commitments').delete().eq('user_id', context.userId).eq('is_sample', true),
      context.supabase.from('scorecards').delete().eq('user_id', context.userId).eq('is_sample', true),
      context.supabase.from('quarterly_narratives').delete().eq('user_id', context.userId).eq('is_sample', true),
    ]);
    if (transactions.error ?? imports.error ?? commitments.error ?? scorecards.error ?? narratives.error) throw new Error('Sample records could not be cleared.');
    return { ok: true };
  });

export const clearWorkspaceFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [transactions, imports, rules, goals, reviews, narratives, profile] = await Promise.all([
      context.supabase.from('transactions').delete().eq('user_id', context.userId),
      context.supabase.from('imports').delete().eq('user_id', context.userId),
      context.supabase.from('merchant_rules').delete().eq('user_id', context.userId),
      context.supabase.from('goals').delete().eq('user_id', context.userId),
      context.supabase.from('suggestion_reviews').delete().eq('user_id', context.userId),
      context.supabase.from('quarterly_narratives').delete().eq('user_id', context.userId),
      context.supabase.from('money_profiles').delete().eq('user_id', context.userId),
    ]);
    if (transactions.error ?? imports.error ?? rules.error ?? goals.error ?? reviews.error ?? narratives.error ?? profile.error) throw new Error('Your workspace could not be cleared.');
    return { ok: true };
  });

export const deleteAccountFn = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ confirmation: z.literal('DELETE') }))
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Identity comes exclusively from the verified bearer, never client input.
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) throw new Error('Your account could not be deleted. Your account remains available; please try again.');
    return { ok: true };
  });
