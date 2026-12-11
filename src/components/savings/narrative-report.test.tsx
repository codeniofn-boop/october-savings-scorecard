import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NarrativeReport } from './narrative-report';
import { buildQuarterlyReport } from '@/domain/quarterly';
import { narrativeInput, templateNarrative } from '@/domain/narrative';
const { read,write }=vi.hoisted(()=>({read:vi.fn(),write:vi.fn()}));
vi.mock('@/lib/narrative.functions',()=>({loadNarrativeFn:read,writeNarrativeFn:write}));
vi.mock('./auth',()=>({useAuth:()=>({user:{id:'owner-test'}})}));
vi.mock('@tanstack/react-start',async original=>({...await original<typeof import('@tanstack/react-start')>(),useServerFn:(fn:unknown)=>fn}));
const goal={name:'Goal',amount:100000,date:'2027-01-01',income:null,startingSavings:0,currency:'CAD'} as const;
const purchase=(id:string,date:string,amount:number)=>({id,date,merchant:'loblaws',description:'NEVER SEND DESCRIPTION',amount,currency:'CAD' as const,category:'groceries' as const,sample:false,excluded:false});
// One complete month (purchases on the 1st, 12th and 24th), still $600 of groceries in total.
const report=buildQuarterlyReport([purchase('real','2026-03-01',-20000),purchase('real2','2026-03-12',-20000),purchase('real3','2026-03-24',-20000)],goal);
// A single purchase is not a complete month, so its monthly figures are not reliable.
const thinReport=buildQuarterlyReport([purchase('thin','2026-03-01',-60000)],goal);
function mount() {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}><NarrativeReport report={report} city="Toronto" places={[]}/></QueryClientProvider>);
}
describe('Opt-in quarterly writing',()=>{
  beforeEach(()=>{read.mockReset();write.mockReset();read.mockResolvedValue(null);});
  it('keeps AI writing switched off until the statements cover a full month',async()=>{
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    render(<QueryClientProvider client={client}><NarrativeReport report={thinReport} city={null} places={[]}/></QueryClientProvider>);
    await waitFor(()=>expect(read).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button',{name:'Write my savings report'})).toBeDisabled();
    expect(screen.getByText(/AI writing is switched off until your statements cover about a month \(28 days or more\)/)).toBeInTheDocument();
    expect(write).not.toHaveBeenCalled();
  });
  it('sends nothing to AI on opening, previewing or cancelling the report',async()=>{
    mount();
    await waitFor(()=>expect(read).toHaveBeenCalledTimes(1));
    expect(write).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Write my savings report'}));
    fireEvent.click(screen.getByText('Show technical details'));
    const approved=JSON.parse(screen.getByLabelText('Data sent to AI').textContent ?? '{}');
    expect(approved.categoryTotals.find((c:{category:string})=>c.category==='groceries').totalCents).toBe(60000);
    expect(JSON.stringify(approved)).not.toContain('NEVER SEND DESCRIPTION');
    expect(approved.city).toBe('Toronto');
    fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
    expect(write).not.toHaveBeenCalled();
  });
  it('submits exactly the reviewed data only after explicit consent',async()=>{
    const input=narrativeInput(report,'Toronto',[]);
    write.mockResolvedValue({input,report:templateNarrative(input),source:'template',saved:true,updatedAt:'2026-12-10T04:40:00Z'});
    mount();
    fireEvent.click(screen.getByRole('button',{name:'Write my savings report'}));
    fireEvent.click(screen.getByText('Show technical details'));
    const approved=JSON.parse(screen.getByLabelText('Data sent to AI').textContent ?? '{}');
    fireEvent.click(screen.getByRole('button',{name:'Send approved data and write'}));
    await waitFor(()=>expect(write).toHaveBeenCalledWith({data:{input:approved,consent:true,rewrite:false}}));
    await screen.findByRole('button',{name:'Rewrite'});
    expect(write).toHaveBeenCalledTimes(1);
  });
  it('loads a saved report without regeneration and previews fresh data for Rewrite',async()=>{
    const input=narrativeInput(report,null,[]);
    read.mockResolvedValue({input,report:templateNarrative(input),source:'ai',saved:true,updatedAt:'2026-12-10T04:40:00Z'});
    mount();
    fireEvent.click(await screen.findByRole('button',{name:'Rewrite'}));
    fireEvent.click(screen.getByText('Show technical details'));
    expect(JSON.parse(screen.getByLabelText('Data sent to AI').textContent ?? '{}').city).toBe('Toronto');
    expect(write).not.toHaveBeenCalled();
    write.mockResolvedValue({input,report:templateNarrative(input),source:'ai',saved:true,updatedAt:'2026-12-10T04:40:00Z'});
    fireEvent.click(screen.getByRole('button',{name:'Send approved data and write'}));
    await waitFor(()=>expect(write.mock.calls[0]?.[0].data.rewrite).toBe(true));
  });
  it('keeps the template on a failed write without retrying automatically',async()=>{
    write.mockRejectedValue(new Error('unavailable'));
    mount();
    fireEvent.click(screen.getByRole('button',{name:'Write my savings report'}));
    fireEvent.click(screen.getByRole('button',{name:'Send approved data and write'}));
    await screen.findByRole('button',{name:'Rewrite'});
    expect(write).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('shows the daily AI report limit and keeps the saved report',async()=>{
    const input=narrativeInput(report,'Toronto',[]);
    const saved={input,report:templateNarrative(input),source:'ai',saved:true,updatedAt:'2026-12-10T04:40:00Z',fallbackReason:null};
    read.mockResolvedValue(saved);
    write.mockRejectedValue(new Error("You've written 10 reports today. Try again tomorrow."));
    mount();
    fireEvent.click(await screen.findByRole('button',{name:'Rewrite'}));
    fireEvent.click(screen.getByRole('button',{name:'Send approved data and write'}));
    expect(await screen.findByRole('alert')).toHaveTextContent("You've written 10 reports today. Try again tomorrow.");
    expect(screen.getByText(/Written by AI and fact-checked/)).toBeInTheDocument();
    expect(screen.queryByTestId('fallback-reason')).toBeNull();
  });
  it('shows the fallback reason to the signed-in owner',async()=>{
    const input=narrativeInput(report,null,[]);
    read.mockResolvedValue({input,report:templateNarrative(input),source:'template',saved:true,updatedAt:'2026-12-10T04:40:00Z',fallbackReason:'bad_json'});
    mount();
    expect(await screen.findByText(/The AI's reply couldn't be used/)).toBeInTheDocument();
    expect(screen.queryByText(/bad_json/)).toBeNull();
  });
});
