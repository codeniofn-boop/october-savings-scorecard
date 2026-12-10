export const maskSensitive = (s: string) => s.replace(/\b(?:\d[ -]?){9,19}\b/g, '[masked]');
