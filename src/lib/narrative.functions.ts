import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { narrativeInputSchema, validateNarrative, type NarrativeInput, type NarrativeReport } from '@/domain/narrative';

const keySchema = z.object({ quarterStart:z.string().regex(/^\d{4}-\d{2}-01$/), currency:z.enum(['CAD','USD']) }).strict();
export interface SavedNarrative { input:NarrativeInput; report:NarrativeReport; source:'ai'|'template'; updatedAt:string; saved:boolean; fallbackReason?:string|null }
function readSaved(value: { input_data:unknown; report:unknown; source:string; updated_at:string; fallback_reason?:string|null }): SavedNarrative | null {
  const input = narrativeInputSchema.safeParse(value.input_data);
  if (!input.success) return null;
  const report = validateNarrative(value.report,input.data);
  if (!report || (value.source !== 'ai' && value.source !== 'template')) return null;
  return { input:input.data, report, source:value.source, updatedAt:value.updated_at, saved:true, fallbackReason:value.fallback_reason ?? null };
}
export const loadNarrativeFn = createServerFn({ method:'POST' })
  .middleware([requireSupabaseAuth]).inputValidator(keySchema)
  .handler(async ({ data,context }): Promise<SavedNarrative|null> => {
    const { data:row } = await context.supabase.from('quarterly_narratives').select('input_data,report,source,updated_at,fallback_reason').eq('user_id',context.userId).eq('quarter_start',data.quarterStart).eq('currency',data.currency).maybeSingle();
    return row ? readSaved(row) : null;
  });
export const writeNarrativeFn = createServerFn({ method:'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ input:narrativeInputSchema, consent:z.literal(true), rewrite:z.boolean() }).strict())
  .handler(async ({ data,context }): Promise<SavedNarrative> => {
    const input = data.input, quarterStart = `${input.quarter.first}-01`;
    if (!data.rewrite) {
      const { data:row } = await context.supabase.from('quarterly_narratives').select('input_data,report,source,updated_at,fallback_reason').eq('user_id',context.userId).eq('quarter_start',quarterStart).eq('currency',input.quarter.currency).maybeSingle();
      const saved = row ? readSaved(row) : null;
      if (saved) return saved;
    }
    const { generateNarrative } = await import('@/lib/narrative.server');
    const { report,source,fallbackReason } = await generateNarrative(input);
    const { data:origins,error:originError } = await context.supabase.from('transactions').select('is_sample').eq('user_id',context.userId).eq('currency',input.quarter.currency).eq('excluded',false).gte('transaction_date',quarterStart).lt('transaction_date',new Date(Date.UTC(Number(input.quarter.last.slice(0,4)),Number(input.quarter.last.slice(5,7)),1)).toISOString().slice(0,10)).range(0,9999);
    const isSample = !originError && Boolean(origins?.length) && (origins ?? []).every(row=>row.is_sample);
    const { error,data:stored } = await context.supabase.from('quarterly_narratives').upsert({ user_id:context.userId, quarter_start:quarterStart, currency:input.quarter.currency, input_data:input, report, source, fallback_reason:fallbackReason, is_sample:isSample },{onConflict:'user_id,quarter_start,currency'}).select('updated_at').single();
    return { input,report,source,fallbackReason,updatedAt:stored?.updated_at ?? new Date().toISOString(),saved:!error };
  });
