# Stage 2: smarter monthly check-in (design)

Approved by the owner on 2026-12-10 ("go ahead"). Next after this: Canadian PDF statement import.

## Why
Make the monthly check-in worth coming back to: point out the few things in the month that deserve a look, show the bills coming up, and show what a small change would do for the goal. No new database tables (Lovable credits are at zero), no new services; everything is computed in the browser from transactions already loaded.

## Goals
1. **Fix old e-Transfer categories.** Rows saved before Stage 0 keep their old category (the owner has 31 sent e-Transfers, $540, under Fees & interest). On load, sent person-to-person rows take the current rule's category (Other, or Housing for rent). Received ones are left as they are.
2. **"Worth a look" alerts** on the check-in, at most 3 for the month, most important first:
   - a category over 30% and at least $25 above your usual (needs a usual);
   - a repeating charge seen for the first time this month (new subscription);
   - a repeating charge whose amount went up this month;
   - a real bank fee this month (Fees & interest, not person-to-person).
3. **"Coming up" bills:** repeating charges (monthly pattern, seen in 2+ months) with the expected next date as "about the 15th" and the last amount, for the month after the chosen month, plus a total.
4. **"What if" for the goal:** pick an extra monthly amount (+$25, +$50, +$100, +$200) and see the new finish month and how many months sooner.

## Non-goals
Better personalised recommendations (deferred until alert use is known); push or email notifications; a calendar grid; dismissing alerts; any database change.

## Anti-goals
Alert fatigue (never more than 3); a judgemental tone (describe, never scold); precise-looking bill dates (always "about").

## Constraints
Pure functions in `src/domain/monthly.ts`, tests first, money in integer cents. Reuse `compareMonth` and `goalProgress`. Nothing new is sent or stored.

## Approaches considered
- **All on the check-in page (chosen):** one monthly ritual, no new navigation.
- A separate Bills page: more discoverable later as a Plus feature, but more navigation now.
- Alerts on the Overview page: seen more often, but cut off from the monthly moment.

## Left to the builder
Exact wording, section order (alerts right after the summary; bills and what-if after commitments) and styling within the existing design.
