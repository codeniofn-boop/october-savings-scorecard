# Pocketplan

A private monthly money coach built with React, TypeScript, TanStack Start, and Supabase. Upload CSV or PDF statements (including RBC, TD, Scotiabank, BMO and CIBC PDFs), review spending, set a goal, choose commitments and challenges, and do a monthly check-in.

**Live app**: https://poktplan.lovable.app

## Privacy model

- Statements are parsed in the browser. Raw CSV/PDF files and filenames are never uploaded.
- Only sanitized transactions, statement date ranges, merchant corrections, per-currency goals, suggestion reviews, commitments, and scorecards are stored.
- CAD and USD records stay separate with no exchange-rate conversion. Monthly figures are averaged over the complete statement months in the latest three-month window (1, 2 or 3 months).
- Exact suggestion amounts use only the user's transactions. Canadian switch/loyalty alternatives use labelled estimate ranges; a user-entered price is labelled separately and never treated as exact.
- All calculations run in the browser. The optional AI-written report ("Write my savings report") sends only the summary the user reviews and approves, to an OpenAI model through Lovable's AI gateway. Sensitive places and people's names are not sent.
- Account/card number sequences are masked before saving.
- Every savings table has owner-only row-level security. Anonymous visitors can use sample mode but cannot access account records.
- No analytics of our own and no investment recommendations. Lovable's hosting adds basic visit statistics, as the Privacy page says.
- Users can download all their data (Settings → Download my data) and delete their account.

## Run locally

```sh
git clone <this-repository-url>
cd <repository-name>
npm install
npm run dev
```

Use Node.js and npm locally. The Lovable sandbox uses Bun (`bun.lock`), so never commit `package-lock.json`.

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
- `ROADMAP.md`: what's done, in progress and planned.

Informational only. Not financial advice.
