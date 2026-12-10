import { factCheckNarrative, narrativeRequest, templateNarrative, type NarrativeInput, type NarrativeReport } from '@/domain/narrative';

export type NarrativeResult = { report:NarrativeReport; source:'ai'|'template'; fallbackReason:string|null };
export async function generateNarrative(input:NarrativeInput): Promise<NarrativeResult> {
  const fallback = (reason:string): NarrativeResult => {
    console.warn('Quarterly writing fell back to built-in report', { reason });
    return { report:templateNarrative(input), source:'template', fallbackReason:reason.slice(0,400) };
  };
  let sdk: typeof import('@lovable.dev/ai-gateway');
  try { sdk = await import('@lovable.dev/ai-gateway'); }
  catch (error) { console.error('Quarterly writing SDK unavailable', { name:error instanceof Error ? error.name : typeof error }); return fallback('gateway_error:sdk_unavailable'); }
  let text = '', completed = false, incomplete = false, refused = false;
  try {
    const stream = await sdk.streamResponse(narrativeRequest(input));
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') text += event.delta;
      if (event.type === 'response.completed') completed = true;
      if (event.type === 'response.incomplete') incomplete = true;
      if (event.type === 'response.refusal.delta') refused = true;
    }
  } catch (error) {
    if (error instanceof sdk.GatewayError) {
      console.warn('Quarterly writing unavailable', { code:error.code, outcome:error.outcome });
      return fallback(`gateway_error:${error.code}`);
    }
    console.error('Quarterly writing failed', { name:error instanceof Error ? error.name : typeof error, message:error instanceof Error ? error.message.slice(0,200) : undefined });
    return fallback('gateway_error:unexpected');
  }
  if (refused) return fallback('refused');
  if (incomplete || !completed) return fallback('incomplete');
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return fallback('bad_json'); }
  const checked = factCheckNarrative(parsed,input);
  return checked.ok ? { report:checked.report, source:'ai', fallbackReason:null } : fallback(checked.reason);
}
