import { useEffect, useState, type FormEvent } from 'react';
import { estimatesReviewed } from '@/domain/quarterly';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Check, CheckCircle2, ChevronDown, ChevronRight, Info, Pencil, Plus, Printer, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { categoryLabels, money } from '@/domain/engine';
import { strategyLabels, suggestionRangeText, suggestionToCommitment, type QuarterSuggestion, type SpendingFinding } from '@/domain/quarterly';
import { nextCommitmentMonth, useReport, useWorkspace } from './workspace';
import { EmptyState, PageHeader } from './shell';
import { CoverageNote } from './coverage-note';
import { alternativesFor, type NearbyPlace } from '@/domain/location';
import { LocationPanel, NearbyList } from './nearby-places';
import { NarrativeReport } from './narrative-report';
import { isChallenge } from '@/domain/challenges';

const confidenceLabels: Record<QuarterSuggestion['confidence'], string> = { exact: 'Exact', 'published price': 'Published price', 'estimate range': 'Estimate' };
const sourceLabels: Record<QuarterSuggestion['source'], string> = { transactions: 'From your statements', 'Canadian merchant table': `Typical savings range (${estimatesReviewed})`, 'US merchant table': `Typical savings range (${estimatesReviewed})`, 'your entered price': 'Your price' };
const findingLabels: Record<SpendingFinding['type'], string> = { 'price-increase': 'Price went up', 'duplicate-subscription': 'Possible duplicate', 'after-payday-spike': 'After payday', 'frequent-small-purchases': 'Small purchases' };

function monthName(month: string) {
  return new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function quarterName(first: string, last: string) {
  const firstName = new Date(`${first}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' });
  return `${firstName} – ${monthName(last)}`;
}

function SavingsValues({ suggestion }: { suggestion: QuarterSuggestion }) {
  const yearly = suggestion.yearlyLow === suggestion.yearlyHigh
    ? money(suggestion.yearlySavings, suggestion.currency)
    : `${money(suggestion.yearlyLow, suggestion.currency)}–${money(suggestion.yearlyHigh, suggestion.currency)}`;
  return <div className="suggestion-values"><div><span>Monthly savings</span><strong>{suggestionRangeText(suggestion)}</strong></div><div><span>Yearly savings</span><strong>{yearly}</strong></div></div>;
}

function SuggestionEditor({ suggestion, quarterStart, onClose }: { suggestion: QuarterSuggestion; quarterStart: string; onClose: () => void }) {
  const w = useWorkspace();
  const [target, setTarget] = useState(suggestion.metric === 'count' ? String(suggestion.target) : String(suggestion.target / 100));
  const [price, setPrice] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const numericTarget = Number(target);
    const numericPrice = price === '' ? null : Number(price);
    if (!Number.isFinite(numericTarget) || numericTarget < 0 || (suggestion.metric === 'count' && !Number.isInteger(numericTarget))) return;
    if (numericPrice !== null && (!Number.isFinite(numericPrice) || numericPrice < 0)) return;
    void w.reviewSuggestion(quarterStart, {
      suggestionId: suggestion.id,
      target: suggestion.metric === 'count' ? numericTarget : Math.round(numericTarget * 100),
      ...(numericPrice === null ? {} : { actualPrice: Math.round(numericPrice * 100) }),
    });
    onClose();
  }
  return <form className="suggestion-editor" onSubmit={submit}>
    <label>{suggestion.metric === 'count' ? 'Monthly purchase target' : `Monthly spending target (${suggestion.currency})`}
      <input aria-label="Edited monthly target" type="number" min="0" step={suggestion.metric === 'count' ? '1' : '0.01'} value={target} onChange={event => setTarget(event.target.value)} required />
    </label>
    {suggestion.alternative && <label>Real price per purchase at {suggestion.alternative} ({suggestion.currency})
      <input aria-label="Real alternative price" type="number" min="0" step="0.01" placeholder="Optional — replace the estimate" value={price} onChange={event => setPrice(event.target.value)} />
      <small>Your price replaces the estimate range. It is labelled “published price”, never exact.</small>
    </label>}
    <div><Button type="submit" size="sm" disabled={w.saving}><Check />Save changes</Button><Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button></div>
  </form>;
}

export function QuarterlyReportPage() {
  const w = useWorkspace();
  const r = useReport();
  const [tab, setTab] = useState('suggestions');
  const [editing, setEditing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [city, setCity] = useState<string | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[] | null>(null);
  useEffect(() => { setNearbyPlaces(null); setCity(null); }, [w.currency]);
  const quarterStart = `${r.quarter.first}-01`;
  const activeCommitments = w.commitments.filter(c => (c.currency ?? 'USD') === w.currency && !isChallenge(c));

  if (!w.analysis.some(t => t.currency === w.currency)) return <><PageHeader eyebrow="YOUR QUARTERLY REPORT" title="Three months. One clear plan." description="Upload statements or load samples to begin." /><EmptyState /></>;

  return <div className="quarterly-print">
    <div className="print-only report-print-header"><strong>Pocketplan spending report</strong><span>{quarterName(r.quarter.first, r.quarter.last)} · {w.currency} · Made {new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
    <PageHeader eyebrow={`${w.currency} · ROLLING THREE-MONTH REPORT`} title="Your quarter, fully accounted for." description={`${quarterName(r.quarter.first, r.quarter.last)} · Exact figures come from your transactions; alternatives are clearly labelled estimates.`} upload />
    <div className="report-print-bar no-print"><span>Saves what’s on screen: the written plan and the open tab.</span><Button type="button" variant="outline" size="sm" onClick={() => { document.querySelectorAll<HTMLDetailsElement>('.quarterly-print details').forEach(d => { d.open = true; }); window.print(); }}><Printer />Save as PDF</Button></div>
    <CoverageNote />
    <div className="no-print"><LocationPanel transactions={w.analysis} currency={w.currency} onPlaces={setNearbyPlaces} onCity={setCity} homeArea={w.profile?.homeArea ?? null} noCar={w.profile?.answers.transport === 'transit-pass' || w.profile?.answers.transport === 'neither'} /></div>
    {r.mostlyUnsorted && <div className="info-banner" role="status"><Info size={17} /><span>Much of your spending isn't sorted yet — <Link to="/transactions">fix categories on Transactions</Link> for a better plan.</span></div>}
    <NarrativeReport report={r} city={city} places={nearbyPlaces ?? []} profile={w.profile} />
    <div className="report-tabs no-print" role="tablist" aria-label="Quarterly report sections">{[
      ['suggestions', 'Ranked suggestions'], ['merchants', 'Stores'], ['categories', 'By category'], ['findings', 'Worth a look'], ['comparison', 'Previous quarter'],
    ].map(([id, label]) => <Button key={id} role="tab" aria-selected={tab === id} variant="ghost" className={tab === id ? 'selected' : ''} onClick={() => setTab(id ?? 'suggestions')}>{label}</Button>)}</div>

    {tab === 'suggestions' && <>
      <div className="report-summary"><div><span>Quarter spending</span><strong>{money(r.quarterSpending, w.currency)}</strong></div><div><span>Monthly average</span><strong>{money(r.spending, w.currency)}</strong></div><div><span>Yearly pace</span><strong className="positive">{money(r.spending * 12, w.currency)}</strong></div></div>
      <div className="info-banner"><Info size={17} />Suggestions are ranked by savings divided by effort. Choosing one does not add overlapping savings together.</div>
      <div className="quarter-suggestion-list">{r.suggestions.filter((s, index) => showAll || index < 3 || activeCommitments.some(c => c.id === s.id) || editing === s.id).map(suggestion => {
        const selected = activeCommitments.some(c => c.id === suggestion.id);
        return <article className="quarter-suggestion" key={suggestion.id}>
          <div className="suggestion-rank">{String(suggestion.rank).padStart(2, '0')}</div>
          <div className="suggestion-main"><div className="suggestion-labels"><span className="neutral-badge">{strategyLabels[suggestion.strategy]}</span><span className={suggestion.confidence === 'exact' ? 'success-badge' : 'warning-badge'}>{confidenceLabels[suggestion.confidence]}</span><span className="effort-label">{suggestion.difficulty} effort</span></div><h2>{suggestion.title}</h2><p>{suggestion.description}</p><small>{categoryLabels[suggestion.category]} · {sourceLabels[suggestion.source]}</small></div>
          <SavingsValues suggestion={suggestion} />
          <div className="suggestion-actions"><Button variant={selected ? 'default' : 'outline'} size="sm" disabled={!w.ready || w.saving} onClick={() => void w.toggleCommitment(suggestionToCommitment(suggestion, nextCommitmentMonth(r.quarter.last)))}>{selected ? <><Check />Committed</> : <><Plus />Commit</>}</Button><Button variant="ghost" size="sm" onClick={() => setEditing(editing === suggestion.id ? null : suggestion.id)}><Pencil />Edit</Button><Button variant="ghost" size="sm" onClick={() => void w.reviewSuggestion(quarterStart, { suggestionId: suggestion.id, dismissed: true })}><X />Dismiss</Button></div>
          {editing === suggestion.id && <SuggestionEditor key={suggestion.id} suggestion={suggestion} quarterStart={quarterStart} onClose={() => setEditing(null)} />}
          {(suggestion.strategy === 'switch-store' || suggestion.strategy === 'switch-plan') && nearbyPlaces !== null && <div className="suggestion-nearby"><h3>Nearby options</h3><p className="text-xs text-muted-foreground my-2">Check current prices before you switch.</p><NearbyList places={alternativesFor(nearbyPlaces, suggestion.category, suggestion.merchant, suggestion.name)} currency={w.currency} />{!alternativesFor(nearbyPlaces, suggestion.category, suggestion.merchant, suggestion.name).length && <p className="text-xs text-muted-foreground">No matching places nearby.</p>}<p className="location-attribution">© OpenStreetMap contributors</p></div>}
        </article>;
      })}</div>
      {r.suggestions.length > 3 && <Button variant="ghost" className="mt-3" onClick={() => setShowAll(v => !v)}>{showAll ? 'Show the top 3 only' : `Show all ${r.suggestions.length} ideas`}</Button>}
      {!r.suggestions.length && <div className="empty-state"><h2>No active suggestions.</h2><p>Restore a dismissed option below or review the merchant evaluations.</p></div>}
      {r.dismissedSuggestions.length > 0 && <section className="report-section"><h2>Dismissed suggestions</h2><p>Restoring removes the saved dismissal for this quarter.</p>{r.dismissedSuggestions.map(suggestion => <div className="dismissed-row" key={suggestion.id}><span>{suggestion.title}</span><Button variant="outline" size="sm" onClick={() => void w.reviewSuggestion(quarterStart, { suggestionId: suggestion.id, dismissed: false })}><RotateCcw />Restore</Button></div>)}</section>}
    </>}

    {tab === 'merchants' && <section className="report-section"><h2>Your stores</h2><p>Each store with its total, monthly average, number of purchases and the ways you could save there.</p><div className="quarter-merchant-list">{r.merchantGroups.map(group => <details key={group.key} className="merchant-quarter-card"><summary><div><strong>{group.name}</strong><span>{categoryLabels[group.category]}</span></div><div><span>Quarter</span><strong>{money(group.total, w.currency)}</strong></div><div><span>Monthly avg.</span><strong>{money(group.monthlyAverage, w.currency)}</strong></div><div><span>Yearly pace</span><strong>{money(group.yearlyPace, w.currency)}</strong></div><div><span>Trips</span><strong>{group.trips}</strong></div><div><span>Avg. / trip</span><strong>{money(group.averagePerTrip, w.currency)}</strong></div><ChevronDown /></summary><div className="strategy-evaluation-grid">{group.evaluations.map(evaluation => <div key={evaluation.strategy}><strong>{strategyLabels[evaluation.strategy]}</strong><p>{evaluation.reason}</p>{evaluation.suggestionId && <span className="included-label"><Check size={13} />Option available</span>}</div>)}</div><p className="merchant-quarter-link no-print"><Link to="/transactions" search={{ q: group.name }} className="text-link">See purchases at {group.name}<ChevronRight size={13} aria-hidden="true" /></Link></p></details>)}</div></section>}

    {tab === 'categories' && <section className="report-section"><div className="section-heading"><div><h2>Every spending category is covered</h2><p>{money(r.coverageTotal, w.currency)} accounted for · {r.fullyCovered ? '100% of included quarter spending' : 'Coverage needs review'}.</p></div><span className="success-badge">100% coverage</span></div><div className="table-scroll"><table><thead><tr><th>Category</th><th>Quarter total</th><th>Monthly average</th><th>Options</th><th>Why no option?</th></tr></thead><tbody>{r.categoryCoverage.map(category => <tr key={category.category}><td><Link to="/transactions" search={{ category: category.category }} className="mover-link"><strong>{category.name}</strong></Link></td><td>{money(category.total, w.currency)}</td><td>{money(category.monthlyAverage, w.currency)}</td><td>{category.suggestionIds.length}</td><td className="coverage-reason">{category.reason ?? 'At least one realistic option is listed.'}</td></tr>)}</tbody></table></div></section>}

    {tab === 'findings' && <><div className="finding-grid">{r.findings.map(finding => <FindingCard key={finding.id} finding={finding} />)}</div>{!r.findings.length && <div className="empty-state"><h2>Nothing stands out this quarter.</h2><p>We found no price increases, possible duplicate charges, after-payday spending or lots of small purchases.</p></div>}<p className="subtle-note">These are prompts to check your own records. A possible duplicate charge is not proof of an error.</p></>}

    {tab === 'comparison' && <section className="report-section"><h2>Compared with {quarterName(r.comparison.quarter.first, r.comparison.quarter.last)}</h2><p>Months without a statement count as $0.</p><div className="report-summary"><div><span>Previous quarter</span><strong>{money(r.comparison.spending, w.currency)}</strong></div><div><span>Current quarter</span><strong>{money(r.quarterSpending, w.currency)}</strong></div><div><span>Change</span><strong className={r.comparison.spendingChange <= 0 ? 'positive' : ''}>{r.comparison.spendingChange > 0 ? '+' : ''}{money(r.comparison.spendingChange, w.currency)}</strong></div></div><div className="table-scroll"><table><thead><tr><th>Merchant</th><th>Previous</th><th>Current</th><th>Trips before → now</th><th className="text-right">Change</th></tr></thead><tbody>{r.comparison.merchants.map(group => <tr key={group.key}><td><strong>{group.name}</strong></td><td>{money(group.previous, w.currency)}</td><td>{money(group.current, w.currency)}</td><td>{group.previousTrips} → {group.currentTrips}</td><td className="amount-cell">{group.change > 0 ? '+' : ''}{money(group.change, w.currency)}</td></tr>)}</tbody></table></div></section>}
    <p className="subtle-note">All calculations run on your device. Nothing is sent to an AI service unless you choose Write my savings report, which sends only the summary you review, to an OpenAI model through Lovable’s AI gateway. Estimates are not guarantees.</p>
    <p className="print-only report-print-footer">Made with Pocketplan from your own statements. Estimates are not guarantees. Informational only, not financial advice.</p>
  </div>;
}

function FindingCard({ finding }: { finding: SpendingFinding }) {
  const w = useWorkspace();
  return <article className="finding-card"><span className="warning-badge">{findingLabels[finding.type]}</span><h2>{finding.title}</h2><p>{finding.description}</p><div><span><strong>{money(finding.monthlyCost, w.currency)}</strong> monthly cost</span><span><strong>{money(finding.yearlyCost, w.currency)}</strong> yearly cost</span></div></article>;
}

export function QuarterlyCommitmentsPage() {
  const w = useWorkspace();
  const r = useReport();
  const active = w.commitments.filter(c => (c.currency ?? 'USD') === w.currency && !isChallenge(c));
  if (!w.analysis.some(t => t.currency === w.currency)) return <><PageHeader eyebrow="MY COMMITMENTS" title="Small promises to yourself." description="Choose up to three quarterly suggestions." /><EmptyState /></>;
  return <><PageHeader eyebrow={`${w.currency} · ${quarterName(r.quarter.first, r.quarter.last)}`} title="Turn a suggestion into a target." description="Pick up to three changes. Your next monthly check-in measures the same merchant and currency." />
    <CoverageNote />
    <div className="commitment-summary"><span><CheckCircle2 size={20} /><strong>{active.length} of 3</strong> commitments chosen</span><span><strong>{money(active.reduce((sum, c) => sum + c.savings, 0), w.currency)}</strong> potential monthly savings</span></div>
    <div className="commitment-grid">{r.suggestions.map(suggestion => {
      const selected = active.some(c => c.id === suggestion.id);
      return <div key={suggestion.id} className={`commitment-card ${selected ? 'selected' : ''}`}><div className="plan-card-top"><span className="neutral-badge">{strategyLabels[suggestion.strategy]}</span><span className="effort-label">{suggestion.difficulty}</span></div><h2>{suggestion.title}</h2><p>{suggestion.description}</p><div className="commitment-target"><span>Your target · {confidenceLabels[suggestion.confidence].toLowerCase()}</span><strong>{suggestion.metric === 'count' ? `${suggestion.target} purchases / month` : `${money(suggestion.target, w.currency)} / month`}</strong></div><div className="plan-card-saving"><strong>{suggestionRangeText(suggestion)}</strong><span>potential savings / month</span></div><Button variant={selected ? 'default' : 'outline'} className="w-full" disabled={!w.ready || w.saving || (!selected && active.length >= 3)} onClick={() => void w.toggleCommitment(suggestionToCommitment(suggestion, nextCommitmentMonth(r.quarter.last)))}>{selected ? <><Check />Committed — remove</> : <><Plus />Choose this change</>}</Button></div>;
    })}</div>
    <div className="plan-bottom"><div><h3>Your plan can grow with you.</h3><p>We’ll measure your next month against these targets, not against anyone else.</p></div>{active.length ? <Button asChild><Link to="/scorecard">See my scorecard<ArrowRight /></Link></Button> : <Button disabled>See my scorecard<ArrowRight /></Button>}</div>
  </>;
}

