import { createContext } from 'react';
import type { Transaction, Goal, Commitment, Category, Currency } from '@/domain/engine';
import type { SuggestionReview } from '@/domain/quarterly';
import type { MoneyProfile } from '@/domain/profile';
import type { SavedScorecard, SavedSuggestionReview, ScorecardResult } from '@/lib/savings.functions';

export interface Workspace {
  transactions: Transaction[];
  /** Same rows with received e-Transfers netted against sent ones; for reports, never for saving or the Transactions list. */
  analysis: Transaction[];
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
  updateGoal: (goal: Goal) => Promise<boolean>;
  loadSamples: (fourth?: boolean) => Promise<void>;
  clearSamples: () => Promise<void>;
  addTransactions: (transactions: Transaction[], sourceFormat?: 'csv' | 'pdf') => Promise<number>;
  correctCategory: (merchant: string, category: Category) => Promise<void>;
  /** Removes these transactions (and, when signed in, the saved copies). False if it could not. */
  removeTransactions: (ids: string[]) => Promise<boolean>;
  /** Removes what the latest upload added. */
  undoLastUpload: () => Promise<void>;
  reviewSuggestion: (quarterStart: string, review: SuggestionReview) => Promise<void>;
  toggleCommitment: (commitment: Commitment) => Promise<void>;
  saveScorecard: (month: string, score: { saved: number; cumulative: number; projected: string | null; adjustment: string; results: ScorecardResult[] }) => Promise<boolean>;
  clearAll: () => Promise<void>;
  profile: MoneyProfile | null;
  saveProfile: (profile: MoneyProfile) => Promise<boolean>;
  deleteProfile: () => Promise<void>;
}

// Keep context identity outside the provider's React Refresh boundary.
export const WorkspaceContext = createContext<Workspace | null>(null);