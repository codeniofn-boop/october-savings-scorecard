export const maskSensitive = (s: string) => s.replace(/\b\d(?:[ -]?\d){8,18}\b/g, '[masked]');
