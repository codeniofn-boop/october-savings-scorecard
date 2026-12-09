# Personal savings prototype

## Approval and hosting constraint
No application code or services will be changed until you approve this plan.

Your requested **plain static Vite site on Vercel plus a Supabase Edge Function cannot be delivered unchanged in this Lovable project**. Its required framework is React/TypeScript with TanStack Start and Vite; secure server work must use TanStack server functions, not Supabase Edge Functions. The proposed implementation preserves the product and browser-only statement processing, but uses this framework and its supported publishing path. It is **not a portable static-only build**. Vercel deployment would require a separately verified compatible server deployment, not a static upload.

To honor your free database requirement, connect your own free Supabase project through **Settings → General → External Supabase → Connect** after approval. I will not activate a different paid service silently. Free public hosting must be verified before claiming completion; the current project has no published URL. Optional Anthropic rewriting incurs provider charges and is off by default. If the exact static/Vercel/Edge Function requirements are non-negotiable, do not approve this adapted plan.

## What to build
1. Email/password signup, confirmation, sign-in, sign-out, and password recovery. As confirmed, no extra profile table: only authentication and savings records.
2. A focused, accessible savings workspace with statement upload, goal entry, transaction review, report, commitments, and monthly scorecard; a calm, non-judgmental presentation, not a marketing page.
3. Local CSV/PDF extraction with confidence checks and manual mapping. PDFs without reliable extractable text show a clear recovery path, never guessed transactions. Mask account/card numbers locally before saving anything.
4. A pure TypeScript engine for merchant normalization, categorization, fixed/flexible classification, overlap de-duplication, transfer/payment exclusion, recurring charges, patterns, goal gap, ranked savings changes, and scorecards. Use integer minor currency units; define date, partial-month, income, and rounding conventions explicitly and test them. Never combine different currencies silently.
5. Reports containing every requested section and numeric targets. Support merchant corrections, selecting 2–3 commitments, fourth-month comparison, and encouraging adjustments. Keep a baseline so later uploads do not rewrite the starting point.
6. Deterministic fake statements spanning four months in two CSV layouts and a PDF, a generator, downloadable fixtures, signed-in sample loading, fourth-month loading, and one-click sample clearing without deleting real records.
7. Account/data deletion with server-verified identity and cascading removal. Optional aggregate-only narrative rewriting validates a strict numeric shape, uses a configurable model, and falls back silently on missing key or provider failure. Default templates require no AI or paid API.
8. Beginner README, SQL migrations, tests, and a verified public deployment where access and credentials permit.

## Proposed file structure
```text
src/
  routes/
    __root.tsx                 shared shell and session lifecycle
    index.tsx                 entry into the savings workspace
    auth.tsx                  signup, sign-in, recovery request
    reset-password.tsx        public recovery form
    _authenticated/
      route.tsx               signed-in layout
      dashboard.tsx
      upload.tsx
      transactions.tsx
      goal.tsx
      report.tsx
      commitments.tsx
      scorecard.tsx
      settings.tsx
  components/
    ui/                       existing accessible controls
    savings/                  forms, charts, report sections
  domain/
    types.ts, parsing.ts, categorization.ts, deduplication.ts
    recurring.ts, report.ts, plan.ts, scorecard.ts, templates.ts
    *.test.ts                 pure engine tests
  integrations/supabase/      generated connection and auth helpers
  lib/
    savings.queries.ts        owner-scoped reads and mutations
    account.functions.ts      authenticated account deletion
    narrative.functions.ts    optional authenticated rewriting
    narrative-schema.ts       strict aggregate-only contract
  styles.css                  semantic design tokens
supabase/migrations/          versioned schema through schema tooling
scripts/
  generate-samples.ts
  verify-user-isolation.ts
public/samples/               generated CSV/PDF fixtures
src/test/                     routing and workflow tests
README.md
.env.example                  public config names only, no secrets
roadmap.md
```

## Database tables
All user-owned rows link to `auth.users` with cascading deletion. Store monetary values as integer minor units and include currency. No raw files, full account numbers, or card numbers.

| Table | Main fields and purpose |
| --- | --- |
| `imports` | ID, owner, covered dates, source format, sample flag, import status/time; metadata only, no raw file or unsanitized filename. |
| `transactions` | ID, owner, date, sanitized description/merchant, amount, currency, category, exclusion reason, sample flag, deterministic fingerprint. Unique `(user_id, fingerprint)` enforces de-duplication. |
| `import_transactions` | Owner, import ID, transaction ID; records overlapping import provenance without duplicating transactions. Enforce same-owner references and preserve real records when clearing sample imports. |
| `merchant_rules` | Owner, normalized merchant, corrected category/exclusion; unique per owner and merchant. |
| `goals` | Owner, target amount/date, income override, starting date/savings, baseline period and computed baseline values; active goal. |
| `commitments` | Owner, goal, metric/category/merchant, baseline, measurable target, estimated savings, start date, active state. |
| `scorecards` | Owner, goal, month, commitment results, actual/net savings, cumulative savings, projected date, adjustment, calculation version; unique goal/month. |

No `profiles` or role tables are needed, as confirmed. Savings records remain private to their owner.

Every new table gets explicit grants **before** RLS and owner-scoped SELECT/INSERT/UPDATE/DELETE policies. Updates and inserts enforce ownership with `WITH CHECK`; joined records cannot reference another user's goal, import, or transaction. Anonymous users get no savings-data access. Privileged credentials stay server-only and are used only for verified account deletion, not ordinary reads.

## Validation and completion
- Vitest covers parser layouts/signs/dates, mapping confidence, masking, merchant corrections, duplicate handling, transfer exclusions, recurring intervals/increases/duplicates, and every report/plan/scorecard calculation using concrete fixture totals.
- Test sample clearing, baseline stability, monthly scorecard refresh, narrative validation/fallback, and complete account deletion.
- With two actual test accounts, prove user B cannot read or modify user A's records, including relationship injection; verify deleted account rows are gone.
- Exercise the full signed-in journey with three sample months, a goal, report, 2–3 commitments, fourth month, scorecard, reload, and deletion. Check desktop/mobile screens.
- README covers project creation/connection, migrations, public keys versus secrets, email redirect settings, `npm run dev`, deployment requirements, limits, and resuming a paused free database.
- Do not claim “done” until tests and account isolation pass and a public URL works. Credentials, account access, hosting compatibility, or unapproved charges remain explicit blockers.

**Approval applies to the adapted hosting/framework approach above; no code has been written yet.**
