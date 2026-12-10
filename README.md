# Pocketplan

A private personal savings workspace built with React, TypeScript, TanStack Start, and Supabase. Upload CSV or text-based PDF statements, review spending, set a goal, choose commitments, and save monthly scorecards.

**Live app**: https://october-savings-scorecard.lovable.app

## Privacy model

- Statements are parsed in the browser. Raw CSV/PDF files and filenames are never uploaded.
- Only sanitized transactions, statement date ranges, merchant corrections, per-currency goals, suggestion reviews, commitments, and scorecards are stored.
- CAD and USD records stay separate with no exchange-rate conversion. Quarterly reports use the latest three calendar months and compare the preceding three.
- Exact suggestion amounts use only the user's transactions. Canadian switch/loyalty alternatives use labelled estimate ranges; a user-entered price is labelled separately and never treated as exact.
- Quarterly calculations and report generation run locally without sending transaction or report data to an AI service.
- Account/card number sequences are masked before saving.
- Every savings table has owner-only row-level security. Anonymous visitors can use sample mode but cannot access account records.
- No analytics, trackers, investment recommendations, or required AI service.

## Run locally

```sh
git clone <this-repository-url>
cd <repository-name>
npm install
npm run dev
```

Use Node.js and npm locally. The Lovable sandbox uses Bun, but the application scripts work with either package manager.

## Supabase setup

This repository expects a Supabase project connected through Lovable's External Supabase integration. The generated client and server environment bindings supply the public browser key and server-only credentials. Never put a service-role key in browser code or commit secret values.

Apply the migrations through Lovable's database migration workflow. Do not edit generated `src/integrations/supabase/types.ts` by hand.

In Supabase **Authentication → Sign In / Providers**, enable email/password sign-up. Under **Authentication → URL Configuration**, add the preview and published app origins to Redirect URLs. Password recovery redirects to `/reset-password` on the current origin. Confirmation and recovery email delivery requires working email settings and is subject to Supabase/provider rate limits.

## Tests

```sh
npm test
npx tsc -b --noEmit
```

The automated suite covers parsing, masking, de-duplication, CAD/USD separation, rolling quarters, merchant/category totals, all eight strategies, Canadian estimate ranges, spending flags, exact edits and real-price replacements, ranking, 100% coverage, previous-quarter comparisons, commitments, scorecards, and routing. Browser verification additionally covers real CAD CSV persistence, refresh restoration, monthly scoring, two-account isolation, and relationship-injection rejection.

## Project structure

- `src/domain`: browser-safe parsing and financial calculations.
- `src/components/savings`: workspace, account, and report screens.
- `src/lib/savings.functions.ts`: authenticated server functions for private reads and writes.
- `src/routes`: public sample/account routes and page metadata.
- `public/samples`: deterministic fake statements; no real financial data.
- `roadmap.md`: remaining verification and optional follow-up work.

Informational only. Not financial advice.
