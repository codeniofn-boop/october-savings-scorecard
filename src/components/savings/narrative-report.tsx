import { Suspense, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { FileText, RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { categoryLabels } from '@/domain/engine';
import { narrativeInput, narrativeRequest, templateNarrative, type NarrativeInput } from '@/domain/narrative';
import type { QuarterlyReport } from '@/domain/quarterly';
import type { NearbyPlace } from '@/domain/location';
import { loadNarrativeFn, writeNarrativeFn, type SavedNarrative } from '@/lib/narrative.functions';
import { useAuth } from './auth';

export function NarrativeReport({ report, city, places }: { report:QuarterlyReport; city:string|null; places:NearbyPlace[] }) {
  const input = useMemo(()=>narrativeInput(report,city,places),[report,city,places]);
  const { user } = useAuth();
  return <Suspense fallback={null}><NarrativeWriter key={`${user?.id ?? 'sample'}:${input.quarter.first}:${input.quarter.currency}`} input={input} signedIn={Boolean(user)} owner={user?.id ?? 'sample'} /></Suspense>;
}
function NarrativeWriter({ input,signedIn,owner }: { input:NarrativeInput; signedIn:boolean; owner:string }) {
  const read = useServerFn(loadNarrativeFn), write = useServerFn(writeNarrativeFn), client = useQueryClient();
  const key = ['quarterly-narrative',owner,input.quarter.first,input.quarter.currency];
  const { data:stored } = useQuery({ queryKey:key, enabled:signedIn, queryFn:async()=> {
    try { return await read({data:{quarterStart:`${input.quarter.first}-01`,currency:input.quarter.currency}}); } catch { return null; }
  }, staleTime:Infinity, retry:false });
  const [preview,setPreview] = useState<NarrativeInput|null>(null);
  const [busy,setBusy] = useState(false);
  const [local,setLocal] = useState<SavedNarrative|null>(null);
  const latest = local ?? stored;
  const rendered = latest?.report ?? templateNarrative(input);
  const source = latest?.source ?? 'template';
  const stale = latest && JSON.stringify(latest.input) !== JSON.stringify(input);
  async function confirm() {
    if (!preview || busy || !signedIn) return;
    const approved = preview;
    setPreview(null); setBusy(true);
    try {
      const saved = await write({data:{input:approved,consent:true,rewrite:Boolean(latest)}});
      setLocal(saved); client.setQueryData(key,saved);
    } catch {
      setLocal({input:approved,report:templateNarrative(approved),source:'template',updatedAt:new Date().toISOString(),saved:false});
    } finally { setBusy(false); }
  }
  return <section className="report-section" aria-label="Written savings report">
    <div className="section-heading"><h2 className="flex items-center gap-2"><FileText size={19}/>Your quarterly money-saving plan</h2><Button variant="outline" disabled={busy} onClick={()=>setPreview(input)}>{latest ? <RotateCcw/> : <Sparkles/>}{latest ? 'Rewrite' : 'Write my savings report'}</Button></div>
    {busy && <p role="status" className="text-sm text-muted-foreground my-3">Writing from your approved numbers…</p>}
    <p className="text-xs text-muted-foreground my-3">{source === 'ai' ? 'Written by AI from your numbers — estimates stay estimates' : 'Built-in report from your numbers — estimates stay estimates'}{latest?.saved ? ' · Saved to your account' : ''}</p>
    {latest && !latest.saved && signedIn && <p className="text-xs text-muted-foreground">This report is available here but could not be saved to your account.</p>}
    {stale && <p className="text-xs text-muted-foreground my-3">This saved report uses earlier approved numbers. Rewrite to include your latest totals and nearby results.</p>}
    <h3 className="font-semibold my-3">Summary</h3><p className="text-sm leading-relaxed">{rendered.summary.join(' ')}</p>
    <h3 className="font-semibold my-3">Top {rendered.actions.length} actions · savings versus effort</h3>
    <ol className="list-decimal pl-5 space-y-3 text-sm leading-relaxed">{rendered.actions.map(a=><li key={a.id}>{a.text}</li>)}</ol>
    <details className="mt-5"><summary className="cursor-pointer font-semibold">Plan by category</summary><div className="grid gap-5 mt-4 sm:grid-cols-2">{rendered.sections.map(s=><section key={s.category} className="min-w-0"><h3 className="font-semibold mb-2">{categoryLabels[s.category]}</h3>{s.paragraphs.map((p,index)=><p key={index} className="text-sm leading-relaxed mb-2 break-words">{p}</p>)}</section>)}</div></details>
    <p className="text-xs text-muted-foreground mt-4">Informational only, not financial advice. Choose alternatives without adding overlapping savings. Check current prices and extra driving costs.</p>
    <Dialog open={Boolean(preview)} onOpenChange={open=>{if(!open)setPreview(null);}}><DialogContent className="max-w-3xl max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Review before sending to AI</DialogTitle><DialogDescription>Only the data below goes to Lovable AI. No raw transactions, descriptions, account numbers, email, or postal code. AI writing may use workspace AI credits; the built-in report remains available.</DialogDescription></DialogHeader>
      {preview && <><h3 className="font-semibold">Exactly what will be shared</h3><p className="text-xs text-muted-foreground">Amounts ending in Cents are integer cents in {preview.quarter.currency}. Location is city only; nearby places are only your previously loaded map results.</p><pre aria-label="Data sent to AI" className="max-h-72 overflow-auto border border-border rounded-md bg-muted p-3 text-xs whitespace-pre-wrap break-all">{JSON.stringify(preview,null,2)}</pre><details><summary className="cursor-pointer text-sm">Complete AI request, writing rules and permitted sentences</summary><pre className="mt-3 max-h-72 overflow-auto border border-border rounded-md p-3 text-xs whitespace-pre-wrap break-all">{JSON.stringify(narrativeRequest(preview),null,2)}</pre></details></>}
      {!signedIn && <p className="text-sm"><Link to="/auth" className="text-primary underline">Sign in</Link> to write and save your report. The built-in plan stays available without an account.</p>}
      <DialogFooter><Button variant="ghost" onClick={()=>setPreview(null)}>Cancel</Button><Button disabled={!signedIn || busy} onClick={()=>void confirm()}><Sparkles/>Send approved data and write</Button></DialogFooter>
    </DialogContent></Dialog>
  </section>;
}
