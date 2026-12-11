import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { addMonths, buildReport, deduplicate, parseCSV, type Transaction, type Goal, type Commitment, type Category, type Currency } from '@/domain/engine';
import { netPersonalTransfers } from '@/domain/transfers';
import { buildQuarterlyReport, quarterForTransactions, type SuggestionReview } from '@/domain/quarterly';
import { useAuth } from './auth';
import { WorkspaceContext as Context } from './workspace-context';
import { filterSuggestions, type MoneyProfile } from '@/domain/profile';
import { commitmentIsSample, defaultCurrency, keepRealRecords, preferredCurrency, sampleCurrency, scorecardIsSample } from '@/domain/sample-origin';
import {
  clearSamplesFn,
  deleteTransactionsFn,
  clearWorkspaceFn,
  deleteProfileFn,
  saveProfileFn,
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

export const defaultGoal: Goal = { name: 'A little more breathing room', amount: 800000, date: '2027-04-01', income: null, startingSavings: 120000, currency: defaultCurrency };
const goalFor = (currency: Currency): Goal => ({ ...defaultGoal, currency });

async function readSamples(fourth = false) {
  const months = fourth ? [10] : [7, 8, 9];
  const all: Transaction[] = [];
  for (const month of months) {
    const response = await fetch(`/samples/2026-${month}-signed.csv`);
    if (!response.ok) throw new Error('Sample statements could not be loaded.');
    const parsed = parseCSV(await response.text(), undefined, true, sampleCurrency);
    if (parsed.needsMapping) throw new Error('The sample statement needs review.');
    all.push(...parsed.transactions);
  }
  return all;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<Record<Currency, Goal>>({ CAD: goalFor('CAD'), USD: goalFor('USD') });
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [scorecards, setScorecards] = useState<SavedScorecard[]>([]);
  const [reviews, setReviews] = useState<SavedSuggestionReview[]>([]);
  const [profile, setProfile] = useState<MoneyProfile | null>(null);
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
  const deleteSaved = useServerFn(deleteTransactionsFn);
  // Ids the latest upload added, so its confirmation can offer Undo.
  const lastAdded = useRef<string[]>([]);
  const clearSavedWorkspace = useServerFn(clearWorkspaceFn);
  const saveSavedProfile = useServerFn(saveProfileFn);
  const deleteSavedProfile = useServerFn(deleteProfileFn);
  const goal = goals[currency];

  useEffect(() => {
    let live = true;
    if (!authReady) return;
    setReady(false);
    setGoals({ CAD: goalFor('CAD'), USD: goalFor('USD') });
    setCurrency(defaultCurrency);
    setCommitments([]);
    setScorecards([]);
    setReviews([]);
    setRules({});
    setProfile(null);
    if (!user) {
      // New, signed-out visitors start empty and see the front page; the sample is one click away.
      setTransactions([]);
      setReady(true);
      return () => { live = false; };
    }
    loadSaved().then(saved => {
      if (!live) return;
      setTransactions(saved.transactions);
      const savedGoals = { CAD: goalFor('CAD'), USD: goalFor('USD') };
      for (const savedGoal of saved.goals) savedGoals[savedGoal.currency] = savedGoal;
      setGoals(savedGoals);
      if (saved.transactions.length) setCurrency(preferredCurrency(saved.transactions));
      setCommitments(saved.commitments);
      setScorecards(saved.scorecards);
      setReviews(saved.reviews);
      setRules(saved.rules);
      setProfile(saved.profile);
      setReady(true);
    }).catch(() => {
      if (!live) return;
      setTransactions([]);
      setReady(true);
      toast.error('Your saved workspace could not be loaded. Please try again.');
    });
    return () => { live = false; };
    // Reload only when the signed-in account changes (user.id), not when the user object is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.id, loadSaved]);

  async function loadSamples(fourth = false) {
    if (!ready) return;
    setSaving(true);
    try {
      const rows = await readSamples(fourth);
      const corrected = rows.map(t => ({ ...t, category: rules[t.merchant] ?? t.category }));
      if (user) await saveTransactions({ data: { transactions: corrected, sourceFormat: 'sample' } });
      setTransactions(previous => deduplicate(previous, corrected));
      setCurrency(sampleCurrency);
      toast.success(fourth ? 'October is ready. Your scorecard is updated.' : 'Three sample months are ready.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load samples.');
    } finally {
      setSaving(false);
    }
  }

  async function addTransactions(incoming: Transaction[], sourceFormat: 'csv' | 'pdf' = 'csv') {
    if (!ready) throw new Error('Please wait for your workspace to finish loading.');
    // Matches the server's limit per upload, so a long export gets plain words instead of a raw check error.
    if (incoming.length > 5000) throw new Error(`This file has ${incoming.length.toLocaleString('en-CA')} transactions. You can add up to 5,000 at a time. Download a shorter date range from your bank and upload each part.`);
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
    const before = new Set(transactions.map(t => t.id));
    lastAdded.current = merged.filter(t => !before.has(t.id)).map(t => t.id);
    setTransactions(merged);
    if (rows[0]) setCurrency(rows[0].currency);
    return merged.length - transactions.length;
  }

  async function removeTransactions(ids: string[]) {
    if (!ready || !ids.length) return false;
    setSaving(true);
    try {
      if (user) await deleteSaved({ data: { ids } });
      const gone = new Set(ids);
      setTransactions(previous => previous.filter(t => !gone.has(t.id)));
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Those transactions could not be removed.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function undoLastUpload() {
    const ids = lastAdded.current;
    if (!ids.length) return;
    if (await removeTransactions(ids)) {
      lastAdded.current = [];
      toast.success(ids.length === 1 ? 'Upload undone. 1 transaction removed.' : `Upload undone. ${ids.length.toLocaleString('en-CA')} transactions removed.`);
    }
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
    // Challenges are one-month extras: they don't count toward the three commitments.
    const currencyCommitments = commitments.filter(item => (item.currency ?? 'USD') === currency && !item.id.startsWith('challenge:'));
    if (!selected && !commitment.id.startsWith('challenge:') && currencyCommitments.length >= 3) {
      toast.error('Choose up to 3 commitments in each currency so your plan stays manageable.');
      return;
    }
    setSaving(true);
    try {
      const updated = { ...commitment, currency: commitment.currency ?? currency, sample: commitmentIsSample(transactions, commitment, commitment.currency ?? currency) };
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
    if (!user) return false;
    try {
      const sample = scorecardIsSample(transactions, currency, month, commitments);
      await saveScore({ data: { month, goal, ...score, sample } });
      setScorecards(previous => [{ month, ...score, sample, currency }, ...previous.filter(item => item.month !== month || item.currency !== currency)]);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your check-in could not be saved. Please try again in a minute.');
      return false;
    }
  }, [goal, saveScore, user, transactions, currency, commitments]);

  async function clearSamples() {
    setSaving(true);
    try {
      if (user) await clearSavedSamples();
      setTransactions(previous => previous.filter(t => !t.sample));
      setCommitments(previous => keepRealRecords(previous));
      setScorecards(previous => keepRealRecords(previous));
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
      setProfile(null);
      setGoals({ CAD: goalFor('CAD'), USD: goalFor('USD') });
      setCurrency(defaultCurrency);
      toast.success(user ? 'Your saved workspace is cleared.' : 'This preview session is cleared.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your workspace could not be cleared.');
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile(next: MoneyProfile) {
    setSaving(true);
    try {
      if (user) await saveSavedProfile({ data: next });
      setProfile(next);
      toast.success(user ? 'Your money profile is saved privately.' : 'Profile kept for this preview session only.');
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your money profile could not be saved.');
      return false;
    } finally { setSaving(false); }
  }

  async function deleteProfile() {
    setSaving(true);
    try {
      if (user) await deleteSavedProfile();
      setProfile(null);
      toast.success('Your money profile is deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your money profile could not be deleted.');
    } finally { setSaving(false); }
  }

  const activeMonths = transactions.filter(t => t.currency === currency).map(t => t.date.slice(0, 7)).sort();
  const activeCommitments = commitments.filter(c => (c.currency ?? 'USD') === currency);
  const firstCommitmentMonth = activeCommitments.map(c => c.startedMonth).sort()[0];

  const analysis = useMemo(() => netPersonalTransfers(transactions), [transactions]);
  return <Context.Provider value={{
    transactions,
    analysis,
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
    updateGoal,
    loadSamples,
    clearSamples,
    addTransactions,
    correctCategory,
    removeTransactions,
    undoLastUpload,
    reviewSuggestion,
    toggleCommitment,
    saveScorecard,
    clearAll,
    profile,
    saveProfile,
    deleteProfile,
  }}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error('Workspace provider is missing.');
  return context;
}

export function useReport() {
  const { analysis: transactions, goal, reviews, profile } = useWorkspace();
  // Building the quarter is the heaviest work on most pages; only redo it when its inputs change.
  return useMemo(() => {
    const quarter = quarterForTransactions(transactions, goal.currency);
    const activeReviews = reviews.filter(review => review.currency === goal.currency && review.quarterStart === `${quarter.first}-01`);
    const report = buildQuarterlyReport(transactions, goal, activeReviews);
    return profile ? { ...report, suggestions: filterSuggestions(report.suggestions, profile.answers) } : report;
  }, [transactions, goal, reviews, profile]);
}

export function nextCommitmentMonth(lastQuarterMonth: string) {
  return addMonths(lastQuarterMonth, 1).slice(0, 7);
}
