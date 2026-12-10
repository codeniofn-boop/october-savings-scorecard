import { beforeEach, describe, expect, it, vi } from 'vitest';
import { narrativeInputSchema, templateNarrative } from '@/domain/narrative';
import { fallbackCode, generateNarrative } from './narrative.server';
const { streamResponse, Gw } = vi.hoisted(()=>({streamResponse:vi.fn(),Gw:class extends Error { code='rate_limited';outcome='not_started'; }}));
vi.mock('@lovable.dev/ai-gateway',()=>({streamResponse,GatewayError:Gw}));
const input=narrativeInputSchema.parse({quarter:{first:'2026-01',last:'2026-03',currency:'CAD'},categoryTotals:[{category:'groceries',totalCents:60000,monthlyAverageCents:20000}],merchantTotals:[],suggestions:[],spendingFlags:[],city:null,nearbyPlaces:[]});
async function* output(value:unknown,complete=true) { yield {type:'response.output_text.delta',delta:JSON.stringify(value)}; if(complete) yield {type:'response.completed'}; }
describe('AI writing fallback',()=>{
  beforeEach(()=>{ streamResponse.mockReset(); });
  it('streams once to completion and accepts only grounded output',async()=>{
    streamResponse.mockResolvedValue(output(templateNarrative(input)));
    expect((await generateNarrative(input)).source).toBe('ai');
    expect(streamResponse).toHaveBeenCalledTimes(1);
    expect(streamResponse.mock.calls[0]?.[0].model).toBe('openai/gpt-6-astra');
  });
  it('silently returns the template on unavailability without replaying inference',async()=>{
    streamResponse.mockRejectedValue(new Error('unavailable'));
    expect(await generateNarrative(input)).toEqual({report:templateNarrative(input),source:'template',fallbackReason:'gateway_error:unexpected'});
    expect(streamResponse).toHaveBeenCalledTimes(1);
  });
  it('replaces a sentence with an invented amount instead of discarding the report',async()=>{
    streamResponse.mockResolvedValue(output({...templateNarrative(input),summary:['Save $50000 at Imaginary Store.']}));
    const result=await generateNarrative(input);
    expect(result.source).toBe('ai');
    expect(result.report.summary.join(' ')).not.toContain('Imaginary');
    expect(result.report.summary[0]).toBe(templateNarrative(input).summary[0]);
  });
  it('rejects incomplete streams',async()=>{
    streamResponse.mockResolvedValue(output(templateNarrative(input),false));
    expect((await generateNarrative(input)).source).toBe('template');
  });
  it('accepts independently worded plans with supplied values',async()=>{
    const report={...templateNarrative(input),summary:['You spent $600.00 on groceries this quarter. Start with one manageable change that fits your routine.']};
    streamResponse.mockResolvedValue(output(report));
    expect(await generateNarrative(input)).toEqual({report,source:'ai',fallbackReason:null});
  });
  it.each(['Try Imaginary Market.','Save 5%.','Visit Ottawa.'])('swaps out a single unsupplied reference: %s',async claim=>{
    streamResponse.mockResolvedValue(output({...templateNarrative(input),summary:[claim]}));
    const result=await generateNarrative(input);
    expect(result.source).toBe('ai');
    expect(result.report.summary).toEqual([templateNarrative(input).summary[0]]);
    expect(streamResponse).toHaveBeenCalledTimes(1);
  });
  const reason=async()=>(await generateNarrative(input)).fallbackReason;
  async function* events(list:unknown[]) { for (const e of list) yield e; }
  it('records gateway_error:<code>',async()=>{ streamResponse.mockRejectedValue(new Gw('x')); expect(await reason()).toBe('gateway_error:rate_limited'); });
  it('records incomplete',async()=>{ streamResponse.mockResolvedValue(events([{type:'response.output_text.delta',delta:'{}'},{type:'response.incomplete'}])); expect(await reason()).toBe('incomplete'); });
  it('records refused',async()=>{ streamResponse.mockResolvedValue(events([{type:'response.refusal.delta',delta:'no'},{type:'response.completed'}])); expect(await reason()).toBe('refused'); });
  it('records bad_json',async()=>{ streamResponse.mockResolvedValue(events([{type:'response.output_text.delta',delta:'{not json'},{type:'response.completed'}])); expect(await reason()).toBe('bad_json'); });
  it('records schema_mismatch',async()=>{ streamResponse.mockResolvedValue(output({summary:'oops'})); expect(await reason()).toBe('schema_mismatch'); });
  it('records wrong_actions_or_sections',async()=>{ streamResponse.mockResolvedValue(output({...templateNarrative(input),sections:[]})); expect(await reason()).toBe('wrong_actions_or_sections'); });
  it('records ungrounded with the first rejected sentence and rule',async()=>{
    streamResponse.mockResolvedValue(output({summary:['Save $9,999.00 now.','Try Imaginary Market.'],actions:[],sections:[{category:'groceries',paragraphs:['Save 5% on food.']}]}));
    expect(await reason()).toBe('ungrounded: "Save $9,999.00 now." (unapproved dollar amount)');
  });
});

describe('Fallback logging',()=>{
  it('logs the reason code without the rejected sentence',async()=>{
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
    const bad='Save $50000 at Imaginary Store.';
    const t=templateNarrative(input);
    streamResponse.mockResolvedValue(output({...t,summary:t.summary.map(()=>bad),actions:t.actions.map(a=>({...a,text:bad})),sections:t.sections.map(x=>({...x,paragraphs:x.paragraphs.map(()=>bad)}))}));
    const result=await generateNarrative(input);
    expect(result.source).toBe('template');
    expect(warn).toHaveBeenCalled();
    const logged=JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('Imaginary Store');
    expect(logged).not.toContain('50000');
    warn.mockRestore();
  });
  it.each([['ungrounded: "Save $5 at X." (unapproved dollar amount)','ungrounded'],['gateway_error:rate_limited','gateway_error:rate_limited'],['bad_json','bad_json']])('%s → %s',(reason,code)=>{ expect(fallbackCode(reason)).toBe(code); });
});
