import { beforeEach, describe, expect, it, vi } from 'vitest';
import { narrativeInputSchema, templateNarrative } from '@/domain/narrative';
import { generateNarrative } from './narrative.server';
const { streamResponse } = vi.hoisted(()=>({streamResponse:vi.fn()}));
vi.mock('@lovable.dev/ai-gateway',()=>({streamResponse,GatewayError:class extends Error { code='test';outcome='not_started'; }}));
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
    expect(await generateNarrative(input)).toEqual({report:templateNarrative(input),source:'template'});
    expect(streamResponse).toHaveBeenCalledTimes(1);
  });
  it('falls back on invented amounts',async()=>{
    streamResponse.mockResolvedValue(output({...templateNarrative(input),summary:['Save $50000 at Imaginary Store.']}));
    expect((await generateNarrative(input)).source).toBe('template');
  });
  it('rejects incomplete streams',async()=>{
    streamResponse.mockResolvedValue(output(templateNarrative(input),false));
    expect((await generateNarrative(input)).source).toBe('template');
  });
  it('accepts independently worded plans with supplied values',async()=>{
    const report={...templateNarrative(input),summary:['You spent $600.00 on groceries this quarter. Start with one manageable change that fits your routine.']};
    streamResponse.mockResolvedValue(output(report));
    expect(await generateNarrative(input)).toEqual({report,source:'ai'});
  });
  it.each(['Try Imaginary Market.','Save 5%.','Visit Ottawa.'])('silently falls back on an unsupplied reference: %s',async claim=>{
    streamResponse.mockResolvedValue(output({...templateNarrative(input),summary:[claim]}));
    expect(await generateNarrative(input)).toEqual({report:templateNarrative(input),source:'template'});
    expect(streamResponse).toHaveBeenCalledTimes(1);
  });
});
