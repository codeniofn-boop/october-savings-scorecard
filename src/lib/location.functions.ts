import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { overpassQueries, placesFromMap, type Coordinates, type MapElement } from '@/domain/location';

export const findLocationFn = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ query: z.string().trim().min(2).max(80), country: z.enum(['ca', 'us']) }))
  .handler(async ({ data }) => {
    // Only the explicitly submitted city/postal code goes to OSM, never statements.
    const params = new URLSearchParams({ q: data.query, countrycodes: data.country, format: 'jsonv2', limit: '1' });
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: { 'User-Agent': 'Pocketplan/1.0 (https://october-savings-scorecard.lovable.app)' }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { location: null, error: `OpenStreetMap location lookup is unavailable (${response.status}). Try again later.` };
      const parsed = z.array(z.object({ lat: z.string(), lon: z.string(), display_name: z.string() })).parse(await response.json());
      const first = parsed[0];
      if (!first) return { location: null, error: 'OpenStreetMap could not locate that postal code or city. Try a city name instead.' };
      const lat = Number(first.lat), lon = Number(first.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { location: null, error: 'OpenStreetMap returned an invalid location.' };
      return { location: { lat, lon, label: first.display_name }, error: null };
    } catch {
      return { location: null, error: 'OpenStreetMap location lookup could not be completed. Try again later.' };
    }
  });

const overpassElement = z.object({
  type: z.string(),
  id: z.number(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  center: z.object({ lat: z.number(), lon: z.number() }).optional(),
  tags: z.record(z.string(), z.string()).optional(),
});

export const nearbyPlacesFn = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ lat: z.number().min(-85).max(85), lon: z.number().min(-180).max(180) }))
  .handler(async ({ data }) => {
    const origin: Coordinates = data;
    try {
      const responses = await Promise.allSettled(overpassQueries(origin).map(async query => {
        let lastStatus = 0;
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await fetch('https://maps.vk.com/osm/tools/overpass/api/interpreter', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              'User-Agent': 'Pocketplan/1.0 (https://october-savings-scorecard.lovable.app)',
            },
            body: new URLSearchParams({ data: query }),
            signal: AbortSignal.timeout(30000),
          });
          if (response.ok) return z.object({ elements: z.array(overpassElement) }).parse(await response.json());
          lastStatus = response.status;
        }
        throw new Error(`Overpass unavailable (${lastStatus})`);
      }));
      const successful = responses.flatMap(response => response.status === 'fulfilled' ? [response.value] : []);
      if (!successful.length) throw new Error('Every Overpass category request failed');
      const elements: MapElement[] = successful.flatMap(response => response.elements).map(element => ({
        type: element.type,
        id: element.id,
        ...(element.lat === undefined ? {} : { lat: element.lat }),
        ...(element.lon === undefined ? {} : { lon: element.lon }),
        ...(element.center === undefined ? {} : { center: element.center }),
        ...(element.tags === undefined ? {} : { tags: element.tags }),
      }));
      const failed = responses.length - successful.length;
      return { places: placesFromMap(elements, origin), error: null, warning: failed ? `${failed} place ${failed === 1 ? 'category is' : 'categories are'} temporarily unavailable. Showing only map records returned successfully; nothing has been substituted.` : null };
    } catch (error) {
      console.error('Overpass nearby-place lookup failed', error);
      return { places: [], error: 'Overpass nearby places could not be loaded. No alternatives have been substituted.', warning: null };
    }
  });
