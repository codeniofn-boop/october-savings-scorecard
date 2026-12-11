import { describe, expect, it } from 'vitest';
import { clientAddress, coordinatesSchema, createSlidingWindowLimiter, locationQuerySchema, reportLimitMessage, tooManySearchesMessage, transactionCap, transactionCapError } from './limits';

describe('Sliding-window limiter', () => {
  it('allows the limit within the window, then blocks until the oldest use expires', () => {
    let now = 0;
    const limiter = createSlidingWindowLimiter({ limit: 3, windowMs: 1000, now: () => now });
    expect([limiter.take('a'), limiter.take('a'), limiter.take('a'), limiter.take('a')]).toEqual([true, true, true, false]);
    expect(limiter.take('b')).toBe(true);
    now = 999; expect(limiter.take('a')).toBe(false);
    now = 1000; expect(limiter.take('a')).toBe(true);
    expect([limiter.take('a'), limiter.take('a'), limiter.take('a')]).toEqual([true, true, false]);
  });
  it('treats a known earlier count (floor) as used and records nothing when blocked', () => {
    const limiter = createSlidingWindowLimiter({ limit: 3, windowMs: 1000, now: () => 0 });
    expect(limiter.take('a', 3)).toBe(false);
    expect(limiter.count('a')).toBe(0);
    expect(limiter.take('a', 2)).toBe(true);
    expect(limiter.take('a', 2)).toBe(true);
    expect(limiter.take('a', 0)).toBe(true);
    expect(limiter.take('a', 0)).toBe(false);
  });
  it('keeps memory bounded by forgetting the least recently seen keys', () => {
    const limiter = createSlidingWindowLimiter({ limit: 1, windowMs: 1000, maxKeys: 2, now: () => 0 });
    limiter.take('a'); limiter.take('b'); limiter.take('c');
    expect(limiter.size()).toBe(2);
    expect(limiter.take('c')).toBe(false);
    expect(limiter.take('a')).toBe(true);
  });
});

describe('Abuse-limit rules', () => {
  it('words the AI report limit for the person', () => {
    expect(reportLimitMessage).toBe("You've written 10 reports today. Try again tomorrow.");
    expect(tooManySearchesMessage).toBe('Too many searches. Try again in a few minutes.');
  });
  it('caps stored transactions at 25,000 per account, counting the whole upload', () => {
    expect(transactionCap).toBe(25000);
    expect(transactionCapError(0, 5000)).toBeNull();
    expect(transactionCapError(20000, 5000)).toBeNull();
    expect(transactionCapError(20001, 5000)).toBe('You have 20,001 saved transactions, and this upload adds up to 5,000 more. Each account can keep up to 25,000. To make room, clear sample data or your saved workspace in Settings, then upload again.');
    expect(transactionCapError(25000, 1)).toMatch(/^You have 25,000 saved transactions, and this upload adds up to 1 more\./);
  });
  it('reads the visitor address from the edge header first and never trusts an empty value', () => {
    expect(clientAddress(new Headers({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }))).toBe('203.0.113.7');
    expect(clientAddress(new Headers({ 'x-real-ip': ' 198.51.100.2 ' }))).toBe('198.51.100.2');
    expect(clientAddress(new Headers({ 'x-forwarded-for': '198.51.100.3, 10.0.0.1' }))).toBe('198.51.100.3');
    expect(clientAddress(new Headers({ 'x-forwarded-for': ' , ' }))).toBe('unknown');
    expect(clientAddress(new Headers())).toBe('unknown');
    expect(clientAddress(undefined)).toBe('unknown');
    expect(clientAddress(new Headers({ 'cf-connecting-ip': 'x'.repeat(200) })).length).toBe(64);
  });
  it('accepts real city or postal-code searches and rejects oversized or odd input', () => {
    for (const query of ['Toronto', 'M5V 2T6', '90210', "Coeur d'Alene, ID", 'Saint-Jean-sur-Richelieu, QC', 'Montréal'])
      expect(locationQuerySchema.safeParse({ query, country: 'ca' }).success).toBe(true);
    for (const query of ['x', 'a'.repeat(61), 'Toronto<script>', 'Toronto\nOttawa', '{"a":1}'])
      expect(locationQuerySchema.safeParse({ query, country: 'ca' }).success).toBe(false);
    expect(locationQuerySchema.safeParse({ query: 'Toronto', country: 'ca', extra: 1 }).success).toBe(false);
  });
  it('only accepts coordinates in Canada or the United States', () => {
    for (const point of [{ lat: 43.65, lon: -79.38 }, { lat: 21.3, lon: -157.85 }, { lat: 64.84, lon: -147.72 }, { lat: 82.5, lon: -62.3 }])
      expect(coordinatesSchema.safeParse(point).success).toBe(true);
    for (const point of [{ lat: 51.5, lon: -0.12 }, { lat: -33.9, lon: 151.2 }, { lat: Number.NaN, lon: -79 }, { lat: 43, lon: Number.POSITIVE_INFINITY }, { lat: 43, lon: -79, extra: 1 }])
      expect(coordinatesSchema.safeParse(point).success).toBe(false);
  });
});
