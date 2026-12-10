import { z } from 'zod';
import { overpassQuery, placesFromMap, type Coordinates, type MapElement, type NearbyPlace, type PlaceKind } from '@/domain/location';

export const overpassServers = [
  { host: 'overpass-api.de', url: 'https://overpass-api.de/api/interpreter' },
  { host: 'maps.vk.com', url: 'https://maps.vk.com/osm/tools/overpass/api/interpreter' },
] as const;
export const nearbyCacheDurationMs = 24 * 60 * 60 * 1000;

interface CachedSearch {
  expiresAt: number;
  places: NearbyPlace[];
  overpassServer: string;
}

export type NearbyCache = Map<string, CachedSearch>;
const successfulSearches: NearbyCache = new Map();

const overpassElement = z.object({
  type: z.string(),
  id: z.number(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  center: z.object({ lat: z.number(), lon: z.number() }).optional(),
  tags: z.record(z.string(), z.string()).optional(),
});
const overpassResponse = z.object({ elements: z.array(overpassElement), remark: z.string().optional() });

interface SearchOptions {
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  cache?: NearbyCache;
}

const defaultSleep = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds));

export function nearbyCacheKey(origin: Coordinates, kind: PlaceKind) {
  return `${origin.lat.toFixed(5)},${origin.lon.toFixed(5)}:${kind}`;
}

export async function searchNearbyPlaces(origin: Coordinates, kind: PlaceKind, options: SearchOptions = {}) {
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const cache = options.cache ?? successfulSearches;
  const key = nearbyCacheKey(origin, kind);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now()) {
    return { places: cached.places, overpassServer: cached.overpassServer, cached: true, error: null };
  }
  if (cached) cache.delete(key);

  let failedAttempts = 0;
  let lastError: unknown = null;
  for (const server of overpassServers) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (failedAttempts) await sleep(Math.min(1000, 250 * 2 ** (failedAttempts - 1)));
      try {
        const response = await fetchFn(server.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': 'Pocketplan/1.0 (https://october-savings-scorecard.lovable.app)',
          },
          body: new URLSearchParams({ data: overpassQuery(origin, kind) }),
          signal: AbortSignal.timeout(40000),
        });
        if (!response.ok) throw new Error(`${server.host} returned ${response.status}`);
        const parsed = overpassResponse.parse(await response.json());
        if (parsed.remark) throw new Error(`${server.host} returned an incomplete search`);
        const elements: MapElement[] = parsed.elements.map(element => ({
          type: element.type,
          id: element.id,
          ...(element.lat === undefined ? {} : { lat: element.lat }),
          ...(element.lon === undefined ? {} : { lon: element.lon }),
          ...(element.center === undefined ? {} : { center: element.center }),
          ...(element.tags === undefined ? {} : { tags: element.tags }),
        }));
        const places = placesFromMap(elements, origin).filter(place => place.kind === kind);
        if (cache.size >= 100) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey) cache.delete(oldestKey);
        }
        cache.set(key, { expiresAt: now() + nearbyCacheDurationMs, places, overpassServer: server.host });
        return { places, overpassServer: server.host, cached: false, error: null };
      } catch (error) {
        lastError = error;
        failedAttempts++;
      }
    }
  }

  console.error('Overpass nearby-place lookup failed after retries and fallback', lastError);
  return { places: [], overpassServer: null, cached: false, error: 'Nearby places are temporarily unavailable.' };
}
