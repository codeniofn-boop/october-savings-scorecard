import { z } from 'zod';

// Abuse limits as pure, browser-safe rules; the server functions hold the limiter instances and do the I/O.
export const reportDailyLimit = 10, reportWindowMs = 24 * 60 * 60 * 1000;
export const reportLimitMessage = `You've written ${reportDailyLimit} reports today. Try again tomorrow.`;
export const locationLookupLimit = 20, locationWindowMs = 10 * 60 * 1000;
export const tooManySearchesMessage = 'Too many searches. Try again in a few minutes.';
export const transactionCap = 25_000;

const count = (value: number) => value.toLocaleString('en-US');
/** Null when the upload fits; otherwise a friendly reason. Counts every uploaded row, even ones already saved, so a near-full account may be refused a re-upload. */
export function transactionCapError(existing: number, incoming: number, cap = transactionCap): string | null {
  if (existing + incoming <= cap) return null;
  return `You have ${count(existing)} saved transactions, and this upload adds up to ${count(incoming)} more. Each account can keep up to ${count(cap)}. To make room, clear sample data or your saved workspace in Settings, then upload again.`;
}

export interface SlidingWindowLimiter { take(key: string, floor?: number): boolean; count(key: string): number; size(): number }
/**
 * Per-key sliding window kept in this server instance's memory: a best-effort brake, not a guarantee.
 * `take` counts a use and returns true while under the limit; `floor` is a lower bound already known from elsewhere (e.g. the database).
 * Keys idle for a whole window are dropped, and only the `maxKeys` most recently seen keys are kept.
 */
export function createSlidingWindowLimiter({ limit, windowMs, maxKeys = 10_000, now = Date.now }: { limit: number; windowMs: number; maxKeys?: number; now?: () => number }): SlidingWindowLimiter {
  const uses = new Map<string, number[]>();
  const recent = (key: string, at: number) => {
    const kept = (uses.get(key) ?? []).filter(time => time > at - windowMs);
    uses.delete(key);
    if (kept.length) uses.set(key, kept); // re-insert so Map order is least recently seen first
    return kept;
  };
  return {
    take(key, floor = 0) {
      const at = now(), kept = recent(key, at);
      if (Math.max(kept.length, floor) >= limit) return false;
      uses.set(key, [...kept, at]);
      while (uses.size > maxKeys) uses.delete(uses.keys().next().value!);
      return true;
    },
    count: key => recent(key, now()).length,
    size: () => uses.size,
  };
}

/** The visitor's address for per-address limits. cf-connecting-ip is set by Cloudflare's edge; the others are fallbacks for other hosts and can be spoofed. */
export function clientAddress(headers: Headers | undefined | null): string {
  const pick = (value: string | null | undefined) => value?.split(',')[0]?.trim() || null;
  const address = pick(headers?.get('cf-connecting-ip')) ?? pick(headers?.get('x-real-ip')) ?? pick(headers?.get('x-forwarded-for'));
  return address ? address.slice(0, 64) : 'unknown';
}

// A city, town or postal code: letters (accents included), digits, spaces and simple punctuation only.
export const locationQuerySchema = z.object({ query: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\p{N} .,'’()&/-]+$/u), country: z.enum(['ca', 'us']) }).strict();
// Canada and the United States, Hawaii and Alaska included (the Aleutians west of 180° are not).
export const coordinatesSchema = z.object({ lat: z.number().finite().min(18).max(84), lon: z.number().finite().min(-180).max(-50) }).strict();
