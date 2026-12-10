import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { placesFromMap, type Coordinates, type MapElement } from '@/domain/location';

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

export const nearbyPlacesFn = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ lat: z.number().min(-85).max(85), lon: z.number().min(-180).max(180) }))
  .handler(async ({ data }) => {
    const origin: Coordinates = data;
    try {
      for (const radiusKm of [1.5, .75, .375]) {
      const latDelta = radiusKm / 111.32;
      const lonDelta = latDelta / Math.cos(data.lat * Math.PI / 180);
      const bbox = [Math.max(-180, data.lon - lonDelta), data.lat - latDelta, Math.min(180, data.lon + lonDelta), data.lat + latDelta].join(',');
      const response = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${bbox}`, {
        headers: { 'User-Agent': 'Pocketplan/1.0 (https://october-savings-scorecard.lovable.app)' }, signal: AbortSignal.timeout(25000),
      });
      if (!response.ok) {
        const body = await response.text();
        // OSM explicitly asks clients to narrow overly dense bounding boxes.
        if (response.status === 400 && body.includes('too many nodes')) continue;
        return { places: [], radiusKm, error: `OpenStreetMap nearby places are unavailable (${response.status}). No alternatives have been substituted.` };
      }
      const schema = z.object({ elements: z.array(z.object({ type: z.string(), id: z.number(), lat: z.number().optional(), lon: z.number().optional(), nodes: z.array(z.number()).optional(), tags: z.record(z.string(), z.string()).optional() })) });
      const parsed = schema.parse(await response.json());
      const elements: MapElement[] = parsed.elements.map(e => ({ type: e.type, id: e.id, ...(e.lat === undefined ? {} : { lat: e.lat }), ...(e.lon === undefined ? {} : { lon: e.lon }), ...(e.nodes === undefined ? {} : { nodes: e.nodes }), ...(e.tags === undefined ? {} : { tags: e.tags }) }));
      return { places: placesFromMap(elements, origin, radiusKm), radiusKm, error: null };
      }
      return { places: [], radiusKm: .375, error: 'This OpenStreetMap area is too dense to load. Try a more specific postal code or a nearby neighbourhood.' };
    } catch {
      return { places: [], radiusKm: 0, error: 'OpenStreetMap nearby places could not be loaded. No alternatives have been substituted.' };
    }
  });