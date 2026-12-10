import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { addMonths, buildReport, deduplicate, parseCSV, type Transaction, type Goal, type Commitment, type Category, type Currency } from '@/domain/engine';
import { buildQuarterlyReport, quarterForTransactions, type SuggestionReview } from '@/domain/quarterly';
import { useAuth } from './auth';
import {
  clearSamplesFn,
  clearWorkspaceFn,
  loadWorkspaceFn,
  saveGoalFn,
  saveMerchantRuleFn,
  saveScorecardFn,
  saveSuggestionReviewFn,
  saveTransactionsFn,
  setCommitmentFn,
  type SavedScorecard,
  type SavedSuggestionReview,
  type ScorecardResult,
} from '@/lib/savings.functions';

interface Workspace {
  transactions: Transaction[];
  goal: Goal;
  commitments: Commitment[];
  scorecards: SavedScorecard[];
  reviews: SavedSuggestionReview[];
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  ready: boolean;
  saving: boolean;
  isAuthenticated: boolean;
  hasFourth: boolean;
  scorecardMonth: string;
  hasScorecardMonth: boolean;
  updateGoal: (goal: Goal) => Promise<boolean>;
  loadSamples: (fourth?: boolean) => Promise<void>;
  clearSamples: () => Promise<void>;
  addTransactions: (transactions: Transaction[], sourceFormat?: 'csv' | 'pdf') => Promise<number>;
  correctCategory: (merchant: string, category: Category) => Promise<void>;
  reviewSuggestion: (quarterStart: string, review: SuggestionReview) => Promise<void>;
  toggleCommitment: (commitment: Commitment) => Promise<void>;
  saveScorecard: (month: string, score: { saved: number; cumulative: number; projected: string | null; adjustment: string; results: ScorecardResult[] }) => Promise<void>;
  clearAll: () => Promise<void>;
}

const Context = createContext<Workspace | null>(null);
export const defaultGoal: Goal = { name: 'A little more breathing room', amount: 800000, date: '2027-04-01', income: null, startingSavings: 120000, currency: 'USD' };
const goalFor = (currency: Currency): Goal => ({ ...defaultGoal, currency });

async function readSamples(fourth = false) {
  const months = fourth ? [10] : [7, 8, 9];
  const all: Transaction[] = [];
  for (const month of months) {
    const response = await fetch(`/samples/2026-${month}-signed.csv`);
    if (!response.ok) throw new Error('Sample statements could not be loaded.');
    const parsed = parseCSV(await response.text(), undefined, true, 'USD');
    if (parsed.needsMapping) throw new Error('The sample statement needs review.');
    all.push(...parsed.transactions);
  }
  return all;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<Record<Currency, Goal>>({ CAD: goalFor('CAD'), USD: goalFor('USD') });
  const [currency, setCurrency] = useState<Currency>('USD');
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [scorecards, setScorecards] = useState<SavedScorecard[]>([]);
  const [reviews, setReviews] = useState<SavedSuggestionReview[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState<Record<string, Category>>({});
  const loadSaved = useServerFn(loadWorkspaceFn);
  const saveTransactions = useServerFn(saveTransactionsFn);
  const saveGoal = useServerFn(saveGoalFn);
  const saveRule = useServerFn(saveMerchantRuleFn);
  const saveReview = useServerFn(saveSuggestionReviewFn);
  const setSavedCommitment = useServerFn(setCommitmentFn);
  const saveScore = useServerFn(saveScorecardFn);
  const clearSavedSamples = useServerFn(clearSamplesFn);
  const clearSavedWorkspace = useServerFn(clearWorkspaceFn);
  const goal = goals[currency];

  useEffect(() => {
    let live = true;
    if (!authReady) return;
    setReady(false);
    setGoals({ CAD: goalFor('CAD'), USD: goalFor('USD') });
    setCurrency('USD');
    setCommitments([]);
    setScorecards([]);
    setReviews([]);
    setRules({});
    if (!user) {
      readSamples().then(rows => {
        if (!live) return;
        setTransactions(rows);
        setReady(true);
      }).catch(() => {
        if (!live) return;
        setTransactions([]);
        setReady(true);
        toast.error('Could not load the sample workspace.');
      });
      return () => { live = false; };
    }
    loadSaved().then(saved => {
      if (!live) return;
      setTransactions(saved.transactions);
      const savedGoals = { CAD: goalFor('CAD'), USD: goalFor('USD') };
      for (const savedGoal of saved.goals) savedGoals[savedGoal.currency] = savedGoal;
      setGoals(savedGoals);
      const latest = [...saved.transactions].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
      if (latest) setCurrency(latest.currency);
      setCommitments(saved.commitments);
      setScorecards(saved.scorecards);
      setReviews(saved.reviews);
      setRules(saved.rules);
      setReady(true);
    }).catch(() => {
      if (!live) return;
      setTransactions([]);
      setReady(true);
      toast.error('Your saved workspace could not be loaded. Please try again.');
    });
    return () => { live = false; };
  }, [authReady, user?.id, loadSaved]);

  async function loadSamples(fourth = false) {
    if (!ready) return;
    setSaving(true);
    try {
      const rows = await readSamples(fourth);
      const corrected = rows.map(t => ({ ...t, category: rules[t.merchant] ?? t.category }));
      if (user) await saveTransactions({ data: { transactions: corrected, sourceFormat: 'sample' } });
      setTransactions(previous => deduplicate(previous, corrected));
      setCurrency('USD');
      toast.success(fourth ? 'October is ready. Your scorecard is updated.' : 'Three sample months are ready.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load samples.');
    } finally {
      setSaving(false);
    }
  }

  async function addTransactions(incoming: Transaction[], sourceFormat: 'csv' | 'pdf' = 'csv') {
    if (!ready) throw new Error('Please wait for your workspace to finish loading.');
    const rows = incoming.map(t => ({ ...t, category: rules[t.merchant] ?? t.category }));
    const merged = deduplicate(transactions, rows);
    if (user && merged.length > transactions.length) {
      setSaving(true);
      try {
        await saveTransactions({ data: { transactions: rows, sourceFormat } });
      } finally {
        setSaving(false);
      }
    }
    setTransactions(merged);
    if (rows[0]) setCurrency(rows[0].currency);
    return merged.length - transactions.length;
  }

  async function updateGoal(next: Goal) {
    if (!ready) return false;
    setSaving(true);
    try {
      const updated = { ...next, currency };
      if (user) await saveGoal({ data: updated });
      setGoals(previous => ({ ...previous, [currency]: updated }));
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your goal could not be saved.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function correctCategory(merchant: string, category: Category) {
    if (!ready) return;
    setSaving(true);
    try {
      if (user) await saveRule({ data: { merchant, category } });
      setRules(previous => ({ ...previous, [merchant]: category }));
      setTransactions(previous => previous.map(t => t.merchant === merchant ? { ...t, category } : t));
      toast.success('Merchant category saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The category could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function reviewSuggestion(quarterStart: string, review: SuggestionReview) {
    if (!ready || !review.suggestionId) return;
    setSaving(true);
    try {
      if (user) await saveReview({ data: { quarterStart, currency, review } });
      const saved: SavedSuggestionReview = {
        suggestionId: review.suggestionId,
        quarterStart,
        currency,
        dismissed: review.dismissed ?? false,
        ...(review.target === undefined ? {} : { target: review.target }),
        ...(review.actualPrice === undefined ? {} : { actualPrice: review.actualPrice }),
      };
      setReviews(previous => [saved, ...previous.filter(item => !(item.suggestionId === saved.suggestionId && item.quarterStart === quarterStart && item.currency === currency))]);
      toast.success('Your suggestion changes are saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your suggestion changes could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleCommitment(commitment: Commitment) {
    if (!ready) return;
    const selected = commitments.some(item => item.id === commitment.id && (item.currency ?? 'USD') === (commitment.currency ?? currency));
    const currencyCommitments = commitments.filter(item => (item.currency ?? 'USD') === currency);
    if (!selected && currencyCommitments.length >= 3) {
      toast.error('Choose up to 3 commitments in each currency so your plan stays manageable.');
      return;
    }
    setSaving(true);
    try {
      const updated = { ...commitment, currency: commitment.currency ?? currency };
      if (user) await setSavedCommitment({ data: { commitment: updated, selected: !selected, goal } });
      setCommitments(previous => selected
        ? previous.filter(item => !(item.id === commitment.id && (item.currency ?? 'USD') === currency))
        : [...previous, updated]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The commitment could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const saveScorecard = useCallback(async (month: string, score: { saved: number; cumulative: number; projected: string | null; adjustment: string; results: ScorecardResult[] }) => {
    if (!user) return;
    try {
      await saveScore({ data: { month, goal, ...score } });
      setScorecards(previous => [{ month, ...score }, ...previous.filter(item => item.month !== month)]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The scorecard could not be saved.');
    }
  }, [goal, saveScore, user]);

  async function clearSamples() {
    setSaving(true);
    try {
      if (user) await clearSavedSamples();
      setTransactions(previous => previous.filter(t => !t.sample));
      setCommitments([]);
      setScorecards([]);
      toast.success('Sample records cleared. Your uploaded transactions are unchanged.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Sample records could not be cleared.');
    } finally {
      setSaving(false);
    }
  }

  async function clearAll() {
    setSaving(true);
    try {
      if (user) await clearSavedWorkspace();
      setTransactions([]);
      setCommitments([]);
      setScorecards([]);
      setReviews([]);
      setRules({});
      setGoals({ CAD: goalFor('CAD'), USD: goalFor('USD') });
      setCurrency('USD');
      toast.success(user ? 'Your saved workspace is cleared.' : 'This preview session is cleared.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your workspace could not be cleared.');
    } finally {
      setSaving(false);
    }
  }

  const activeMonths = transactions.filter(t => t.currency === currency).map(t => t.date.slice(0, 7)).sort();
  const scorecardMonth = activeMonths.at(-1) ?? '';
  const activeCommitments = commitments.filter(c => (c.currency ?? 'USD') === currency);
  const firstCommitmentMonth = activeCommitments.map(c => c.startedMonth).sort()[0];
  const hasScorecardMonth = Boolean(scorecardMonth && (firstCommitmentMonth ? scorecardMonth >= firstCommitmentMonth : transactions.some(t => t.currency === currency && t.sample && t.date.startsWith('2026-10'))));

  return <Context.Provider value={{
    transactions,
    goal,
    commitments,
    scorecards,
    reviews,
    currency,
    setCurrency,
    ready,
    saving,
    isAuthenticated: Boolean(user),
    hasFourth: transactions.some(t => t.currency === currency && t.sample && t.date.startsWith('2026-10')),
    scorecardMonth,
    hasScorecardMonth,
    updateGoal,
    loadSamples,
    clearSamples,
    addTransactions,
    correctCategory,
    reviewSuggestion,
    toggleCommitment,
    saveScorecard,
    clearAll,
  }}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error('Workspace provider is missing.');
  return context;
}

export function useReport() {
  const { transactions, goal, reviews } = useWorkspace();
  const quarter = quarterForTransactions(transactions, goal.currency);
  const activeReviews = reviews.filter(review => review.currency === goal.currency && review.quarterStart === `${quarter.first}-01`);
  return buildQuarterlyReport(transactions, goal, activeReviews);
}

export function useLegacyReport() {
  const { transactions, goal } = useWorkspace();
  return buildReport(transactions, goal);
}

export function nextCommitmentMonth(lastQuarterMonth: string) {
  return addMonths(lastQuarterMonth, 1).slice(0, 7);
}
