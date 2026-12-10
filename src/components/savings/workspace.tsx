import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { buildReport, deduplicate, parseCSV, type Transaction, type Goal, type Commitment, type Category } from '@/domain/engine';
import { useAuth } from './auth';
import {
  clearSamplesFn,
  clearWorkspaceFn,
  loadWorkspaceFn,
  saveGoalFn,
  saveMerchantRuleFn,
  saveScorecardFn,
  saveTransactionsFn,
  setCommitmentFn,
  type SavedScorecard,
  type ScorecardResult,
} from '@/lib/savings.functions';

interface Workspace {
  transactions: Transaction[];
  goal: Goal;
  commitments: Commitment[];
  scorecards: SavedScorecard[];
  ready: boolean;
  saving: boolean;
  isAuthenticated: boolean;
  hasFourth: boolean;
  updateGoal: (goal: Goal) => Promise<boolean>;
  loadSamples: (fourth?: boolean) => Promise<void>;
  clearSamples: () => Promise<void>;
  addTransactions: (transactions: Transaction[], sourceFormat?: 'csv' | 'pdf') => Promise<number>;
  correctCategory: (merchant: string, category: Category) => Promise<void>;
  toggleCommitment: (commitment: Commitment) => Promise<void>;
  saveScorecard: (month: string, score: { saved: number; cumulative: number; projected: string | null; adjustment: string; results: ScorecardResult[] }) => Promise<void>;
  clearAll: () => Promise<void>;
}

const Context = createContext<Workspace | null>(null);
export const defaultGoal: Goal = { name: 'A little more breathing room', amount: 800000, date: '2027-04-01', income: null, startingSavings: 120000 };

async function readSamples(fourth = false) {
  const months = fourth ? [10] : [7, 8, 9];
  const all: Transaction[] = [];
  for (const month of months) {
    const response = await fetch(`/samples/2026-${month}-signed.csv`);
    if (!response.ok) throw new Error('Sample statements could not be loaded.');
    const parsed = parseCSV(await response.text(), undefined, true);
    if (parsed.needsMapping) throw new Error('The sample statement needs review.');
    all.push(...parsed.transactions);
  }
  return all;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goal, setGoal] = useState(defaultGoal);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [scorecards, setScorecards] = useState<SavedScorecard[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState<Record<string, Category>>({});
  const loadSaved = useServerFn(loadWorkspaceFn);
  const saveTransactions = useServerFn(saveTransactionsFn);
  const saveGoal = useServerFn(saveGoalFn);
  const saveRule = useServerFn(saveMerchantRuleFn);
  const setSavedCommitment = useServerFn(setCommitmentFn);
  const saveScore = useServerFn(saveScorecardFn);
  const clearSavedSamples = useServerFn(clearSamplesFn);
  const clearSavedWorkspace = useServerFn(clearWorkspaceFn);

  useEffect(() => {
    let live = true;
    if (!authReady) return;
    setReady(false);
    setGoal(defaultGoal);
    setCommitments([]);
    setScorecards([]);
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
      setGoal(saved.goal ?? defaultGoal);
      setCommitments(saved.commitments);
      setScorecards(saved.scorecards);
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
    return merged.length - transactions.length;
  }

  async function updateGoal(next: Goal) {
    if (!ready) return false;
    setSaving(true);
    try {
      if (user) await saveGoal({ data: next });
      setGoal(next);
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

  async function toggleCommitment(commitment: Commitment) {
    if (!ready) return;
    const selected = commitments.some(item => item.id === commitment.id);
    if (!selected && commitments.length >= 3) {
      toast.error('Choose up to 3 commitments so your plan stays manageable.');
      return;
    }
    setSaving(true);
    try {
      if (user) await setSavedCommitment({ data: { commitment, selected: !selected, goal } });
      setCommitments(previous => selected ? previous.filter(item => item.id !== commitment.id) : [...previous, commitment]);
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
      setRules({});
      setGoal(defaultGoal);
      toast.success(user ? 'Your saved workspace is cleared.' : 'This preview session is cleared.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your workspace could not be cleared.');
    } finally {
      setSaving(false);
    }
  }

  return <Context.Provider value={{
    transactions,
    goal,
    commitments,
    scorecards,
    ready,
    saving,
    isAuthenticated: Boolean(user),
    hasFourth: transactions.some(t => t.sample && t.date.startsWith('2026-10')),
    updateGoal,
    loadSamples,
    clearSamples,
    addTransactions,
    correctCategory,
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
  const { transactions, goal } = useWorkspace();
  return buildReport(transactions, goal);
}
