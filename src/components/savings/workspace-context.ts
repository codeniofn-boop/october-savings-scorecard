import { createContext } from 'react';
import type { Transaction, Goal, Commitment, Category, Currency } from '@/domain/engine';
import type { SuggestionReview } from '@/domain/quarterly';
import type { MoneyProfile } from '@/domain/profile';
import type { SavedScorecard, SavedSuggestionReview, ScorecardResult } from '@/lib/savings.functions';

export interface Workspace {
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
  profile: MoneyProfile | null;
  saveProfile: (profile: MoneyProfile) => Promise<boolean>;
  deleteProfile: () => Promise<void>;
}

// Keep context identity outside the provider's React Refresh boundary.
export const WorkspaceContext = createContext<Workspace | null>(null);