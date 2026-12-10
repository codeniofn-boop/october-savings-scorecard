<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Savings workspace architecture
- Keep all parsing, normalization, categorization, report, plan, and scorecard calculations in browser-safe plain TypeScript modules under `src/domain`; this makes financial results independently testable.
- Load PDF extraction and its bundled worker dynamically inside the upload action; this keeps browser APIs out of server evaluation and avoids external worker scripts.
- Keep the disconnected preview in React memory with explicitly labeled sample data; never pretend it is authenticated or persist financial records in browser storage.
- Keep sample statements deterministic and generated from one script; fixture outputs and exact calculation tests must stay in sync.
- Use integer minor currency units and calendar-month averages for calculation, with display formatting only at the UI boundary; this avoids floating point report drift.
- Keep quarterly strategies and merchant estimates pure in `src/domain/quarterly.ts`, with no AI or live-price calls; this keeps every financial result deterministic and testable.
- Keep distinct workspace screens in TanStack file routes and use shared page metadata and shell components; this preserves navigation and leaf-specific metadata.
- Define shared React contexts in component-free modules and import account screens directly from their implementation; this preserves provider identity across lazy-route hot updates.
- Keep optional location inference and driving-cost arithmetic in browser-safe domain modules; query OSM only on explicit location submission or place-type selection through validated server functions, returning only named map records and never sending financial records.

- Preserve sample provenance on commitments and scorecards; sample cleanup filters explicit flags, while confirmed self-account deletion uses verified server identity and cascades through private profiles.

- Keep nearby searches scoped to one validated place type and cache successful map results by coordinates and type on both the server and in React memory; this avoids repeated provider work without storing financial records.

- Keep narrative payloads, money/name formatting and conservative free-prose grounding validation in browser-safe domain modules; validate monetary values and entity references independently of the model before accepting generated or saved reports.
- Generate quarterly narratives only after explicit preview consent through authenticated server functions; stream the SDK to completion and persist the latest validated AI or template report per owner/quarter/currency, avoiding inference during reads.

- Fact-check AI narratives per sentence, swapping failures for the built-in sentence at the same spot and accepting AI when at least 70% pass; persist a short fallback_reason so silent fallbacks stay diagnosable.
- Keep descriptor parsing, area/trip/habit detection and answer-based swap filtering pure in `src/domain/profile.ts`; persist only the zod-validated profile summary in `money_profiles`, and apply answer filters in `useReport` so every page and the AI input see the same suggestions.
- Compute after-payday spending only through `src/domain/payday.ts`; the Spending report and money profile must agree.
- Clean merchant identities only in `src/domain/merchant.ts` (brand map, descriptor stripping via `descriptor.ts`, truncation merge); judge 'Private merchant' on the cleaned name, never the raw line.
