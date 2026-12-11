import { isPostalArea } from '@/domain/profile';
import { Suspense, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { FileText, RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { categoryLabels } from '@/domain/engine';
import { narrativeInput, templateNarrative, withProfileShare, type NarrativeInput } from '@/domain/narrative';
import type { MoneyProfile } from '@/domain/profile';
import type { QuarterlyReport } from '@/domain/quarterly';
import type { NearbyPlace } from '@/domain/location';
import { loadNarrativeFn, writeNarrativeFn, type SavedNarrative } from '@/lib/narrative.functions';
import { useAuth } from './auth';
import { NarrativePreview } from './narrative-preview';
import { formatNarrativeText } from '@/domain/narrative-grounding';
import { reportLimitMessage } from '@/domain/limits';

/** Plain-English reason the AI version wasn't used; the raw code stays in the saved record for support. */
export function fallbackMessage(reason: string) {
  const code = reason.split(/[:\s]/)[0];
  if (code === 'gateway_error') return 'The AI writer was busy or unavailable, so this is the built-in version. Try Rewrite later.';
  if (code === 'ungrounded' || code === 'missing_confidence_label' || code === 'wrong_actions_or_sections') return "The AI's version didn't match your numbers closely enough, so this is the built-in version. Try Rewrite for another attempt.";
  return "The AI's reply couldn't be used, so this is the built-in version. Try Rewrite for another attempt.";
}

export function NarrativeReport({ report, city, places, profile = null }: { report:QuarterlyReport; city:string|null; places:NearbyPlace[]; profile?:MoneyProfile|null }) {
  const input = useMemo(()=>narrativeInput(report,city,places),[report,city,places]);
  const { user } = useAuth();
  return <Suspense fallback={null}><NarrativeWriter key={`${user?.id ?? 'sample'}:${input.quarter.first}:${input.quarter.currency}`} reliable={report.coverage.reliable} input={input} signedIn={Boolean(user)} owner={user?.id ?? 'sample'} profile={profile} /></Suspense>;
}
function NarrativeWriter({ input,signedIn,owner,profile,reliable }: { input:NarrativeInput; signedIn:boolean; owner:string; profile:MoneyProfile|null; reliable:boolean }) {
  const [ticks,setTicks] = useState({ homeArea:false, householdSize:false, transport:false });
  const read = useServerFn(loadNarrativeFn), write = useServerFn(writeNarrativeFn), client = useQueryClient();
  const key = ['quarterly-narrative',owner,input.quarter.first,input.quarter.currency];
  const { data:stored } = useQuery({ queryKey:key, enabled:signedIn, queryFn:async()=> {
    try { return await read({data:{quarterStart:`${input.quarter.first}-01`,currency:input.quarter.currency}}); } catch { return null; }
  }, staleTime:Infinity, retry:false });
  const [preview,setPreview] = useState<NarrativeInput|null>(null);
  const [busy,setBusy] = useState(false);
  const [local,setLocal] = useState<SavedNarrative|null>(null);
  const [limited,setLimited] = useState(false);
  const latest = local ?? stored;
  const rendered = latest?.report ?? templateNarrative(input);
  const source = latest?.source ?? 'template';
  const displayText = (text: string) => formatNarrativeText(text,latest?.input ?? input);
  const { profile:_shared, ...savedBase } = latest?.input ?? input;
  const stale = latest && JSON.stringify(savedBase) !== JSON.stringify(input);
  const shared = preview ? withProfileShare(preview, profile ? { homeArea: ticks.homeArea && profile.homeArea && !isPostalArea(profile.homeArea) ? profile.homeArea : null, householdSize: ticks.householdSize ? profile.answers.householdSize ?? null : null, transport: ticks.transport ? profile.answers.transport ?? null : null } : null) : null;
  async function confirm() {
    if (!shared || busy || !signedIn) return;
    const approved = shared;
    setPreview(null); setBusy(true); setLimited(false);
    try {
      const saved = await write({data:{input:approved,consent:true,rewrite:Boolean(latest)}});
      setLocal(saved); client.setQueryData(key,saved);
    } catch (error) {
      // The daily AI limit keeps whatever report is already showing.
      if (error instanceof Error && error.message === reportLimitMessage) { setLimited(true); return; }
      setLocal({input:approved,report:templateNarrative(approved),source:'template',updatedAt:new Date().toISOString(),saved:false,fallbackReason:'gateway_error:request_failed'});
    } finally { setBusy(false); }
  }
  return <section className="report-section" aria-label="Written savings report">
    <div className="section-heading"><h2 className="flex items-center gap-2"><FileText size={19}/>Your quarterly money-saving plan</h2><Button variant="outline" disabled={busy || !reliable} onClick={()=>setPreview(input)}>{latest ? <RotateCcw/> : <Sparkles/>}{latest ? 'Rewrite' : 'Write my savings report'}</Button></div>
    {!reliable && <p className="text-xs text-muted-foreground my-3">AI writing is switched off until your statements cover about a month (28 days or more), because the monthly figures aren’t reliable yet.</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground my-3">Writing from your approved numbers…</p>}
    {limited && <p role="alert" className="text-sm my-3">{reportLimitMessage}</p>}
    <p className="text-xs text-muted-foreground my-3">{source === 'ai' ? 'Written by AI and fact-checked against your numbers' : 'Written from your numbers'}{latest?.saved ? ' · Saved to your account' : ''}</p>
    {signedIn && latest?.source === 'template' && latest.fallbackReason && <p className="text-xs text-muted-foreground" data-testid="fallback-reason">{fallbackMessage(latest.fallbackReason)}</p>}
    {latest && !latest.saved && signedIn && <p className="text-xs text-muted-foreground">This report is available here but could not be saved to your account.</p>}
    {stale && <p className="text-xs text-muted-foreground my-3">This saved report uses earlier approved numbers. Rewrite to include your latest totals and nearby results.</p>}
    <p className="text-xs text-muted-foreground">All amounts in {input.quarter.currency}</p><h3 className="font-semibold my-3">Summary</h3><p className="text-sm leading-relaxed">{rendered.summary.map(displayText).join(' ')}</p>
    <h3 className="font-semibold my-3">Top {rendered.actions.length} actions · savings versus effort</h3>
    <ol className="list-decimal pl-5 space-y-3 text-sm leading-relaxed">{rendered.actions.map(a=><li key={a.id}>{displayText(a.text)}</li>)}</ol>
    <details className="mt-5"><summary className="cursor-pointer font-semibold">Plan by category</summary><div className="grid gap-5 mt-4 sm:grid-cols-2">{rendered.sections.map(s=><section key={s.category} className="min-w-0"><h3 className="font-semibold mb-2">{categoryLabels[s.category]}</h3>{s.paragraphs.map((p,index)=><p key={index} className="text-sm leading-relaxed mb-2 break-words">{displayText(p)}</p>)}</section>)}</div></details>
    <p className="text-xs text-muted-foreground mt-4">The actions are alternatives, so don't add their savings together. Check current prices and any extra driving.</p>
    <Dialog open={Boolean(preview)} onOpenChange={open=>{if(!open)setPreview(null);}}><DialogContent className="max-w-3xl max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Review before sending to AI</DialogTitle><DialogDescription>The report is written by an OpenAI model through Lovable’s AI gateway, using only the data below: no individual transactions, statement lines, account numbers, email or postal code, and no names of people you pay or of clinics, pharmacies or places of worship. If AI writing isn't available, you'll get the built-in report instead.</DialogDescription></DialogHeader>
      {profile && ((profile.homeArea && !isPostalArea(profile.homeArea)) || profile.answers.householdSize || profile.answers.transport) && <fieldset className="text-sm border border-border rounded-md p-3"><legend className="font-semibold px-1">Include from your money profile (optional)</legend>
        {profile.homeArea && !isPostalArea(profile.homeArea) && <label className="flex items-center gap-2"><input type="checkbox" checked={ticks.homeArea} onChange={e=>setTicks(t=>({...t,homeArea:e.target.checked}))}/>Home area: {profile.homeArea}</label>}
        {profile.answers.householdSize && <label className="flex items-center gap-2"><input type="checkbox" checked={ticks.householdSize} onChange={e=>setTicks(t=>({...t,householdSize:e.target.checked}))}/>Household size: {profile.answers.householdSize}</label>}
        {profile.answers.transport && <label className="flex items-center gap-2"><input type="checkbox" checked={ticks.transport} onChange={e=>setTicks(t=>({...t,transport:e.target.checked}))}/>How you get around</label>}
        <p className="text-xs text-muted-foreground mt-1">Your postal code, coordinates and current location are never sent.</p></fieldset>}
      {shared && <NarrativePreview input={shared} />}
      {!signedIn && <p className="text-sm"><Link to="/auth" className="text-primary underline">Sign in</Link> to write and save your report. The built-in plan stays available without an account.</p>}
      <DialogFooter><Button variant="ghost" onClick={()=>setPreview(null)}>Cancel</Button><Button disabled={!signedIn || busy} onClick={()=>void confirm()}><Sparkles/>Send approved data and write</Button></DialogFooter>
    </DialogContent></Dialog>
  </section>;
}
