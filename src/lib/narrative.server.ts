import { narrativeRequest, templateNarrative, validateNarrative, type NarrativeInput } from '@/domain/narrative';

export async function generateNarrative(input:NarrativeInput) {
  const fallback = { report:templateNarrative(input), source:'template' as const };
  try {
    const { streamResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
    try {
      const stream = await streamResponse(narrativeRequest(input));
      let text = '', completed = false, failed = false;
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') text += event.delta;
        if (event.type === 'response.completed') completed = true;
        if (event.type === 'response.incomplete' || event.type === 'response.refusal.delta') failed = true;
      }
      if (completed && !failed) {
        const report = validateNarrative(JSON.parse(text),input);
        if (report) return { report,source:'ai' as const };
      }
    } catch (error) {
      if (error instanceof GatewayError) console.warn('Quarterly writing unavailable', { code:error.code, outcome:error.outcome });
    }
  } catch { /* Unavailable integration uses the same built-in plan. */ }
  return fallback;
}
