import { describe, expect, it, vi } from 'vitest';
import { nearbyCacheDurationMs, searchNearbyPlaces } from './overpass';

const origin = { lat: 43.6532, lon: -79.3832 };
const grocery = { type: 'node', id: 1, lat: 43.6532, lon: -79.3832, tags: { name: 'Real Grocery', shop: 'supermarket' } };
const response = (status: number, elements: unknown[] = []) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ elements }),
}) as Response;
const asFetch = (mock: ReturnType<typeof vi.fn>) => mock as unknown as typeof fetch;
const noSleep = async () => {};

describe('Overpass nearby search', () => {
  it('tries overpass-api.de once when it succeeds', async () => {
    const fetchFn = vi.fn().mockResolvedValue(response(200, [grocery]));
    const result = await searchNearbyPlaces(origin, { fetchFn: asFetch(fetchFn), sleep: noSleep, cache: new Map() });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0]?.[0]).toBe('https://overpass-api.de/api/interpreter');
    expect(result.places.map(place => place.name)).toEqual(['Real Grocery']);
    expect(result.overpassServer).toBe('overpass-api.de');
    expect(result.cached).toBe(false);
  });

  it('retries with backoff and uses VK only after the primary fails', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(response(503))
      .mockRejectedValueOnce(new Error('primary timeout'))
      .mockResolvedValueOnce(response(200, [grocery]));
    const delays: number[] = [];
    const result = await searchNearbyPlaces(origin, {
      fetchFn: asFetch(fetchFn),
      sleep: async milliseconds => { delays.push(milliseconds); },
      cache: new Map(),
    });
    expect(fetchFn.mock.calls.map(call => new URL(call[0] as string).hostname)).toEqual(['overpass-api.de', 'overpass-api.de', 'maps.vk.com']);
    expect(delays).toEqual([250, 500]);
    expect(result.overpassServer).toBe('maps.vk.com');
    expect(result.error).toBeNull();
  });

  it('reuses successful results for one location for 24 hours', async () => {
    let time = 0;
    const fetchFn = vi.fn().mockImplementation(async () => response(200, [grocery]));
    const options = { fetchFn: asFetch(fetchFn), now: () => time, sleep: noSleep, cache: new Map() };
    const first = await searchNearbyPlaces(origin, options);
    time = nearbyCacheDurationMs - 1;
    const second = await searchNearbyPlaces(origin, options);
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.places).toEqual(first.places);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    time = nearbyCacheDurationMs;
    const expired = await searchNearbyPlaces(origin, options);
    expect(expired.cached).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does not share cached results between different locations', async () => {
    const fetchFn = vi.fn().mockImplementation(async () => response(200, [grocery]));
    const options = { fetchFn: asFetch(fetchFn), sleep: noSleep, cache: new Map() };
    await searchNearbyPlaces(origin, options);
    await searchNearbyPlaces({ lat: 45.4215, lon: -75.6972 }, options);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
