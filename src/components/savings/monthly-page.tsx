import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import { ArrowRight, CalendarClock, CalendarPlus, CheckCircle2, Eye, Flag, Info, Printer, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { categoryLabels, exactMoney, money, scorecardKey } from '@/domain/engine';
import { biggestPurchases, checkInAdjustment, checkInCommitments, compareMonth, goalProgress, goalWhatIf, monthAlerts, monthlyTrend, reminderIcs, statementMonths, suggestedSaved, upcomingBills, type MonthAlert } from '@/domain/monthly';
import { displayMerchantName } from '@/domain/merchant';
import { challengesCompleted, isChallenge, suggestChallenges } from '@/domain/challenges';
import { useWorkspace } from './workspace';
import { EmptyState, PageHeader } from './shell';

const monthName = (month: string) => new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonth = (month: string) => new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-CA', { month: 'short', timeZone: 'UTC' });
const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th'}`;
const extras = [2500, 5000, 10000, 20000];

function alertText(a: MonthAlert, currency: Parameters<typeof money>[1]) {
  const store = a.merchant ? displayMerchantName(a.merchant, a.category) : '';
  switch (a.kind) {
    case 'fee': return { title: `Bank fees: ${exactMoney(a.amount, currency)}`, body: 'Check your account plan, or ask your bank whether a fee can be waived.' };
    case 'price-up': return { title: `${store} went up to ${exactMoney(a.amount, currency)}`, body: `It was ${exactMoney(a.previous ?? 0, currency)}. Check the new price is still worth it to you.` };
    case 'new-charge': return { title: `New subscription: ${store}, ${exactMoney(a.amount, currency)}`, body: 'This is the first time it shows up. Make sure it’s one you meant to sign up for.' };
    case 'category-up': return { title: `${a.category ? categoryLabels[a.category] : 'Spending'}: ${money(a.amount, currency)} more than usual`, body: `You usually spend about ${money(a.usual ?? 0, currency)} here. Worth a quick look at what changed.` };
  }
}
const signed = (cents: number, currency: Parameters<typeof money>[1]) => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${money(Math.abs(cents), currency)}`;

function downloadReminder(day: number) {
  const url = `${window.location.origin}/scorecard`;
  const blob = new Blob([reminderIcs(day, new Date(), url)], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'pocketplan-monthly-check-in.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast.success('Open the downloaded file to add the reminder to your calendar.');
}

export function MonthlyCheckInPage() {
  const w = useWorkspace();
  const months = useMemo(() => statementMonths(w.analysis, w.currency), [w.analysis, w.currency]);
  const linked = (useSearch({ strict: false }) as { month?: unknown }).month;
  const [chosen, setChosen] = useState(typeof linked === 'string' ? linked : '');
  useEffect(() => { if (typeof linked === 'string') setChosen(linked); }, [linked]);
  const month = months.includes(chosen) ? chosen : months.at(-1) ?? '';

  const comparison = useMemo(() => month ? compareMonth(w.analysis, w.currency, month) : null, [w.analysis, w.currency, month]);
  const trend = useMemo(() => month ? monthlyTrend(w.analysis, w.currency, month) : [], [w.analysis, w.currency, month]);
  // Raw rows, so each purchase matches what Transactions shows.
  const bigPurchases = useMemo(() => month ? biggestPurchases(w.transactions, w.currency, month, 5, { skipFixed: true }) : [], [w.transactions, w.currency, month]);
  const results = useMemo(() => month ? checkInCommitments(w.analysis, w.commitments, w.goal, month) : [], [w.analysis, w.commitments, w.goal, month]);
  const savedCheckIns = useMemo(() => w.scorecards.filter(s => (s.currency ?? 'USD') === w.currency), [w.scorecards, w.currency]);
  const existing = savedCheckIns.find(s => s.month === month);
  const commitmentResults = results.filter(r => !isChallenge(r));
  const challengeResult = results.find(isChallenge);
  const latestMonth = months.length ? months[months.length - 1] : null;
  const challengeIdeas = useMemo(() => month && month === latestMonth ? suggestChallenges(w.analysis, w.currency, month) : [], [w.analysis, w.currency, month, latestMonth]);
  const nextMonth = challengeIdeas[0]?.startedMonth ?? null;
  const chosenChallenge = nextMonth ? w.commitments.find(c => isChallenge(c) && (c.currency ?? 'USD') === w.currency && c.startedMonth.slice(0, 7) === nextMonth) : undefined;
  const completedChallenges = challengesCompleted(savedCheckIns);
  async function chooseChallenge(idea: (typeof challengeIdeas)[number]) {
    if (chosenChallenge && chosenChallenge.id !== idea.id) await w.toggleCommitment(chosenChallenge);
    await w.toggleCommitment(idea);
  }
  const suggestion = comparison ? suggestedSaved(comparison, w.goal) : null;

  const [putAside, setPutAside] = useState('');
  useEffect(() => {
    const start = existing ? existing.saved : suggestion !== null && suggestion > 0 ? suggestion : null;
    setPutAside(start === null ? '' : String(start / 100));
  }, [month, w.currency, existing?.saved, suggestion]); // eslint-disable-line react-hooks/exhaustive-deps

  const typed = putAside.trim() === '' ? null : Math.round(Number(putAside) * 100);
  const validTyped = typed !== null && Number.isFinite(typed) && Math.abs(typed) <= 100_000_000_00 ? typed : null;
  const checkIns = [...savedCheckIns.filter(s => s.month !== month), ...(validTyped !== null ? [{ month, saved: validTyped }] : [])];
  const progress = goalProgress(w.goal, checkIns, month);
  const adjustment = checkInAdjustment(results);
  const current = validTyped === null ? null : { saved: validTyped, cumulative: progress.saved, projected: progress.projected ? `${progress.projected}-01` : null, adjustment, results };
  const isSaved = Boolean(existing && current && scorecardKey(month, existing) === scorecardKey(month, current));
  const alerts = useMemo(() => month ? monthAlerts(w.analysis, w.currency, month) : [], [w.analysis, w.currency, month]);
  const bills = useMemo(() => month ? upcomingBills(w.analysis, w.currency, month) : [], [w.analysis, w.currency, month]);
  const [extra, setExtra] = useState(5000);
  const whatIf = goalWhatIf(w.goal, checkIns, month, extra);
  const [reminderDay, setReminderDay] = useState(3);
  const [finishing, setFinishing] = useState(false);

  async function finish(e: FormEvent) {
    e.preventDefault();
    if (!current) { toast.error('Enter how much you put aside this month. Use 0 if you didn’t put anything aside.'); return; }
    if (!w.isAuthenticated) { toast.error('Sign in to keep your check-ins. Nothing is saved in sample mode.'); return; }
    setFinishing(true);
    try {
      if (await w.saveScorecard(month, current)) toast.success(`${monthName(month)} check-in saved.`);
    } finally { setFinishing(false); }
  }

  if (!months.length || !comparison) return <><PageHeader eyebrow="MONTHLY CHECK-IN" title="Your monthly check-in." description="Add a statement to see how your month went." /><EmptyState /></>;

  const biggest = Math.max(1, ...trend.map(t => t.spending));
  const movers = comparison.categories.filter(c => c.change !== null && c.change !== 0).slice(0, 5);
  const difference = comparison.usual === null ? null : comparison.spending - comparison.usual;

  return <><PageHeader eyebrow={`${w.currency} · MONTHLY CHECK-IN`} title="Your monthly check-in." description="How your month went, what you put aside, and one thing to try next." />
    <div className="print-only report-print-header"><strong>Pocketplan monthly report</strong><span>{monthName(month)} · {w.currency} · Made {new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}</span></div>
    <div className="checkin-toolbar">
      <label className="no-print">Month<select aria-label="Month to check in" value={month} onChange={e => setChosen(e.target.value)}>{[...months].reverse().map(m => <option key={m} value={m}>{monthName(m)}{savedCheckIns.some(s => s.month === m) ? ' · checked in' : ''}</option>)}</select></label>
      <Button type="button" variant="outline" className="no-print" onClick={() => window.print()}><Printer />Save as PDF</Button>
      {comparison.partial && <p className="checkin-note"><Info size={15} />This statement doesn’t cover the whole month yet. Check in again once you have the full month.</p>}
    </div>

    <div className="summary-grid checkin-summary">
      <div className="summary-card"><div className="summary-label">Spent in {shortMonth(month)}</div><strong>{money(comparison.spending, w.currency)}</strong>
        <p>{difference === null ? 'Your usual appears after your first month.' : difference === 0 ? 'Right on your usual.' : <>{difference > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {money(Math.abs(difference), w.currency)} {difference > 0 ? 'more' : 'less'} than your usual {money(comparison.usual ?? 0, w.currency)}</>}</p></div>
      <div className="summary-card saving-summary"><div className="summary-label">Toward {w.goal.name || 'your goal'}</div><strong>{money(progress.saved, w.currency)}</strong>
        <div className="checkin-bar" role="progressbar" aria-label="Goal progress" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress.percent}%` }} /></div>
        <p>{progress.percent}% of {money(w.goal.amount, w.currency)}{progress.remaining === 0 ? ' · goal reached' : !isSaved && validTyped !== null ? ' · includes this month' : ''}</p></div>
      <div className="summary-card"><div className="summary-label">Finish date</div><strong className="date-stat">{progress.remaining === 0 ? 'Done' : progress.projected ? monthName(progress.projected) : 'Not yet known'}</strong>
        <p>{progress.remaining === 0 ? 'You reached your goal.' : progress.projected ? (progress.onTrack ? 'On track for your target date.' : `Later than your target, ${monthName(w.goal.date.slice(0, 7))}.`) : 'Appears once you’ve put money aside.'}</p></div>
    </div>

    {alerts.length > 0 && <section className="checkin-alerts" aria-label="Worth a look"><h2><Eye size={18} />Worth a look</h2>
      <ul>{alerts.map((a, i) => { const t = alertText(a, w.currency); return <li key={i}><strong>{t.title}</strong><span>{t.body}</span></li>; })}</ul>
    </section>}

    <form className="report-section checkin-confirm" onSubmit={finish}>
      <h2>What did you put aside?</h2>
      <p>{suggestion !== null ? `Your income minus spending was ${money(suggestion, w.currency)}. Change it if you moved a different amount to savings.` : 'This statement has no income on it, so we can’t work it out. Enter the amount if you know it, or 0.'}</p>
      <div className="checkin-row">
        <p className="print-only"><strong>{validTyped === null ? 'Not entered' : money(validTyped, w.currency)}</strong>{isSaved ? ' · confirmed' : ''}</p>
        <label className="no-print">Amount ({w.currency})<input type="number" inputMode="decimal" step="0.01" min="-1000000" max="1000000" value={putAside} onChange={e => setPutAside(e.target.value)} placeholder="0.00" /></label>
        {isSaved ? <span className="checkin-saved no-print"><CheckCircle2 size={16} />Saved</span>
          : <Button type="submit" className="no-print" disabled={finishing || !w.ready}>{existing ? 'Update check-in' : 'Finish check-in'}<ArrowRight /></Button>}
      </div>
      {!w.isAuthenticated && <p className="subtle-note no-print"><Info size={14} />Sign in to keep a history of your check-ins.</p>}
    </form>

    {trend.length > 1 && <section className="report-section"><h2>Spending by month</h2>
      <div className="checkin-trend">{trend.map(t => <div key={t.month} className={t.month === month ? 'current' : ''}><span className="checkin-trend-amount">{money(t.spending, w.currency)}</span><span className="checkin-trend-bar" style={{ height: `${Math.max(4, Math.round(t.spending / biggest * 100))}%` }} /><span className="checkin-trend-month">{shortMonth(t.month)}{t.partial ? '*' : ''}</span></div>)}</div>
      {trend.some(t => t.partial) && <p className="subtle-note">* Statement doesn’t cover the whole month.</p>}
    </section>}

    {movers.length > 0 && <section className="report-section"><h2>What changed</h2><p>Compared with your usual month ({comparison.usualMonths.map(shortMonth).join(', ')}).</p>
      <ul className="checkin-movers">{movers.map(c => <li key={c.category}><span><Link to="/transactions" search={{ month, category: c.category }} className="mover-link">{categoryLabels[c.category]}</Link></span><span>{money(c.thisMonth, w.currency)}</span><span className={(c.change ?? 0) > 0 ? 'up' : 'down'}>{signed(c.change ?? 0, w.currency)}</span></li>)}</ul>
    </section>}

    {bigPurchases.length > 0 && <section className="report-section"><div className="section-heading"><div><h2>Biggest purchases</h2><p>Leaving out regular bills such as rent, utilities and subscriptions.</p></div><Link to="/transactions" search={{ month }} className="text-link no-print">See all of {new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}<ArrowRight size={13} aria-hidden="true" /></Link></div>
      <ol className="biggest-list">{bigPurchases.map(t => <li key={t.id}><span><strong>{displayMerchantName(t.merchant, t.category)}</strong><small>{categoryLabels[t.category]} · {new Date(`${t.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</small></span><span>{exactMoney(-t.amount, t.currency)}</span></li>)}</ol>
    </section>}

    <section className="report-section"><h2>Your commitments</h2>
      {!commitmentResults.length ? <div className="info-banner"><Info size={18} />No commitments for this month yet.<Button variant="link" className="no-print" asChild><Link to="/commitments">Choose up to three<ArrowRight /></Link></Button></div>
        : commitmentResults.map(c => <div className="score-result" key={c.id}><span className={`score-status ${c.status === 'met' ? 'met' : 'partial'}`}>{c.status === 'met' ? <CheckCircle2 size={23} /> : <Target size={23} />}</span><div><h3>{c.title}</h3><p>Target: {c.metric === 'count' ? `${c.target} purchases` : money(c.target, w.currency)} · Actual: {c.metric === 'count' ? `${c.actual} purchases` : money(c.actual, w.currency)} · {c.status === 'met' ? 'Met' : c.status === 'partly met' ? 'Partly met' : 'Missed'}</p></div></div>)}
      <div className="report-narrative"><Target size={26} /><div><h3>For next month</h3><p>{adjustment}</p></div></div>
    </section>

    {challengeResult && <section className="report-section"><h2>This month's challenge</h2>
      <div className="score-result"><span className={`score-status ${challengeResult.status === 'met' ? 'met' : 'partial'}`}>{challengeResult.status === 'met' ? <CheckCircle2 size={23} /> : <Flag size={23} />}</span><div><h3>{challengeResult.title}</h3><p>{challengeResult.metric === 'count' ? `Goal: ${challengeResult.target === 0 ? 'none' : `${challengeResult.target} or fewer`} · You had ${challengeResult.actual}` : `Goal: ${challengeResult.target === 0 ? 'no fees' : `under ${money(challengeResult.target, w.currency)}`} · You spent ${exactMoney(challengeResult.actual, w.currency)}`} · {challengeResult.status === 'met' ? 'Done. Nice work.' : challengeResult.status === 'partly met' ? 'Close. Worth another try.' : 'Not this time, and that is fine.'}</p></div></div>
    </section>}

    {challengeIdeas.length > 0 && <section className="report-section no-print"><h2>Try a challenge in {monthName(nextMonth!).split(' ')[0]}</h2>
      <p>Optional. One month, based on your own spending. Pick one, or skip it.</p>
      <div className="challenge-list">{challengeIdeas.map(idea => {
        const picked = chosenChallenge?.id === idea.id;
        return <div key={idea.id} className={`challenge-card ${picked ? 'selected' : ''}`}><div><h3>{idea.title}</h3><p>{idea.description} Could keep about {money(idea.savings, w.currency)} in your pocket.</p></div>
          <Button type="button" variant={picked ? 'default' : 'outline'} size="sm" disabled={!w.ready} aria-pressed={picked} onClick={() => picked ? w.toggleCommitment(idea) : chooseChallenge(idea)}>{picked ? <><CheckCircle2 />Chosen</> : 'Take this one'}</Button></div>;
      })}</div>
      {chosenChallenge && <p className="subtle-note"><Info size={14} />We'll score it at your {monthName(nextMonth!).split(' ')[0]} check-in. Tap Chosen to drop it.</p>}
    </section>}

    {bills.length > 0 && <section className="report-section"><h2>Coming up in {monthName(bills[0]!.month).split(' ')[0]}</h2><p>Bills and subscriptions that came once a month. Dates are approximate.</p>
      <ul className="checkin-movers checkin-bills">{bills.map(b => <li key={b.merchant}><span>{displayMerchantName(b.merchant, b.category)}</span><span><CalendarClock size={13} />about the {ordinal(b.day)}</span><span>{exactMoney(b.amount, w.currency)}</span></li>)}
        <li className="checkin-total"><span>Total</span><span /><span>{exactMoney(bills.reduce((sum, b) => sum + b.amount, 0), w.currency)}</span></li></ul>
    </section>}

    {progress.remaining > 0 && <section className="report-section"><h2>What if you put aside a little more?</h2>
      <div className="checkin-extras no-print" role="group" aria-label="Extra each month">{extras.map(x => <button type="button" key={x} aria-pressed={extra === x} onClick={() => setExtra(x)}>+{money(x, w.currency)}</button>)}</div>
      <p className="checkin-whatif">{whatIf.projected ? <>With <strong>{money(extra, w.currency)} more</strong> a month, you’d reach {w.goal.name || 'your goal'} in <strong>{monthName(whatIf.projected)}</strong>{whatIf.monthsSooner ? <>, {whatIf.monthsSooner} {whatIf.monthsSooner === 1 ? 'month' : 'months'} sooner</> : ''}.</> : 'Confirm what you put aside to see this.'}</p>
    </section>}

    {savedCheckIns.length > 0 && <section className="report-section"><h2>Past check-ins</h2>
      {completedChallenges > 0 && <p><Flag size={14} /> {completedChallenges} {completedChallenges === 1 ? 'challenge' : 'challenges'} completed so far.</p>}
      <ul className="checkin-movers checkin-history">{[...savedCheckIns].sort((a, b) => b.month.localeCompare(a.month)).map(s => <li key={s.month}><button type="button" onClick={() => setChosen(s.month)}>{monthName(s.month)}</button><span>{money(s.saved, w.currency)} put aside</span><span>{s.results.filter(r => r.status === 'met').length} of {s.results.length} met</span></li>)}</ul>
    </section>}

    <section className="report-section no-print"><h2>Remind me each month</h2><p>Adds a repeating reminder to your own calendar. It contains no amounts or account details.</p>
      <div className="checkin-row"><label>Day of the month<select aria-label="Reminder day of the month" value={reminderDay} onChange={e => setReminderDay(Number(e.target.value))}>{Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}</select></label>
        <Button type="button" variant="outline" onClick={() => downloadReminder(reminderDay)}><CalendarPlus />Add to calendar</Button></div>
    </section>
    <p className="print-only report-print-footer">Made with Pocketplan from your own statements. Estimates are not guarantees. Informational only, not financial advice.</p>
  </>;
}
