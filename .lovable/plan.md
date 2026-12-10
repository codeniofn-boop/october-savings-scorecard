# Quarterly savings engine

## What changes

- Add a browser-safe quarterly engine in `src/domain` that selects the latest three calendar months per currency, groups spending by merchant and category, and compares the preceding three months.
- Add all eight strategy types with monthly/yearly savings, effort, confidence, deterministic ranking, explicit estimate ranges, and no invented exact prices.
- Add a built-in Canadian merchant alternatives table for switch and loyalty suggestions, including cheaper-alternative detection and “shift more of your trips there” wording.
- Add price-increase, duplicate-subscription, after-payday, and frequent-small-purchase findings. Cover every spending category, including a reason when no realistic saving is available.
- Support CAD and USD independently throughout parsing, storage, formatting, reports, commitments, and scorecards without currency conversion.
- Add report controls to edit or dismiss suggestions, replace estimates with a user-entered real price, choose suggestions as commitments, and score them in later months.
- Persist private suggestion reviews and the extra commitment details; keep statement files on-device and send no transaction data to any AI service.

## Technical work

- Add pure TypeScript quarter, strategy, merchant-table, finding, editing, comparison, and scoring modules with exact integer-minor-unit calculations.
- Extend CSV/PDF import with explicit statement currency selection and Canadian merchant categorization.
- Migrate private database constraints for CAD and add owner-only suggestion review storage plus merchant/strategy/currency commitment fields.
- Update the report, commitments, scorecard, upload, and shared currency displays while preserving existing sample data and routes.
- Add exact-number tests for quarter boundaries, CAD/USD separation, group totals, every strategy, alternatives, findings, ranking, 100% coverage, edits/dismissals, real-price replacement, monthly scoring, and previous-quarter comparisons.
- Verify typecheck, tests, build logs, and the main browser flow, including refresh persistence and private-account behavior.
