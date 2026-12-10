# Savings prototype roadmap
- [x] Build browser-only parsing, calculation engine, fixture generator, and tests.
- [x] Build dashboard, uploads, review, goal, report, commitments, and scorecard.
- [x] Add sample-data and clear-data flows, privacy notes, and documentation.
- [x] Connect owner-supplied free database.
- [x] Implement email/password accounts, owner-only tables, and persistent uploads, goals, merchant corrections, commitments, and scorecards.
- [x] Verify two-account isolation, real CSV persistence, and the signed-in refresh journey.
- [ ] Verify public sign-up, email confirmation, and password-recovery delivery with a real inbox — blocked by the provider's email rate limit during testing.
- [x] Implement optional narrative server functions.
- [ ] Verify public free-tier deployment.
- [x] Build rolling three-month CAD/USD reports with eight strategies, Canadian estimates, spending flags, and previous-quarter comparisons.
- [x] Add editable/dismissable suggestions, real-price replacements, persistent reviews, and merchant-level monthly scoring.
- [x] Add exact quarterly calculation tests and verify the end-to-end browser flow.
- [x] Run browser flows, database security checks, and automated tests.

- [x] Add optional city/postal-code lookup, OSM-only nearby alternatives, and extra-driving gas calculations with tests.

- [x] Verify sample-only cleanup, cascading account deletion, Sign in breadcrumb, and CAD defaults.
- [x] Fix Stage 2 location country independence, known-cheaper map labels and ordering, Overpass tag/radius queries, duplicate trip suggestions, and fee titles.
- [x] Consolidate nearby searches into one unioned Overpass query with retry/fallback, accurate failure/privacy copy, and 24-hour location caching.

- [x] Lighten nearby searches to the selected type, cache each location/type for 24 hours, allow 40 seconds, and verify loading/retry labels and tests.

- [x] Add opt-in quarterly writing with an exact data preview, strict grounded output, and silent template fallback.
- [x] Save the latest report per account/quarter/currency and verify rewriting, reload, privacy, and tests.

- [x] Enable independently written AI prose with strict figure/name validation and readable consent review.
- [x] Add the money profile page: on-device area/trip/habit detection, optional questions and device location, saved summary with edit/delete, swap filters, ticked-only AI sharing, and tests.
