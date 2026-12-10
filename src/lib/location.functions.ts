import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { searchNearbyPlaces } from '@/lib/overpass';
import { areaFromAddress } from '@/domain/location';

export const findLocationFn = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ query: z.string().trim().min(2).max(80), country: z.enum(['ca', 'us']) }))
  .handler(async ({ data }) => {
    // Only the explicitly submitted city/postal code goes to OSM, never statements.
    const params = new URLSearchParams({ q: data.query, countrycodes: data.country, format: 'jsonv2', limit: '1', addressdetails: '1' });
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: { 'User-Agent': 'Pocketplan/1.0 (https://poktplan.lovable.app)' }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { location: null, error: `OpenStreetMap location lookup is unavailable (${response.status}). Try again later.` };
      const parsed = z.array(z.object({ lat: z.string(), lon: z.string(), display_name: z.string(), address: z.object({ city: z.string().optional(), town: z.string().optional(), village: z.string().optional(), municipality: z.string().optional() }).optional() })).parse(await response.json());
      const first = parsed[0];
      if (!first) return { location: null, error: 'OpenStreetMap could not locate that postal code or city. Try a city name instead.' };
      const lat = Number(first.lat), lon = Number(first.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { location: null, error: 'OpenStreetMap returned an invalid location.' };
      return { location: { lat, lon, label: first.display_name, city: first.address?.city ?? first.address?.town ?? first.address?.village ?? first.address?.municipality ?? null }, error: null };
    } catch {
      return { location: null, error: 'OpenStreetMap location lookup could not be completed. Try again later.' };
    }
  });

export const nearbyPlacesFn = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ lat: z.number().min(-85).max(85), lon: z.number().min(-180).max(180), kind: z.enum(['groceries', 'gas', 'gym', 'coffee', 'pharmacy']) }))
  .handler(async ({ data }) => searchNearbyPlaces(data, data.kind));

// "Use my current location": the rounded (~1 km) point becomes a town name such as "Toronto, ON". Only the rounded point is sent to OpenStreetMap.
export const areaFromCoordinatesFn = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }))
  .handler(async ({ data }) => {
    const lat = Math.round(data.lat * 100) / 100, lon = Math.round(data.lon * 100) / 100;
    const params = new URLSearchParams({ lat: String(lat), lon: String(lon), format: 'jsonv2', zoom: '10', addressdetails: '1' });
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
        headers: { 'User-Agent': 'Pocketplan/1.0 (https://poktplan.lovable.app)' }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { area: null, error: `OpenStreetMap could not name this location (${response.status}). Type your area instead.` };
      const body = z.object({ address: z.record(z.string(), z.string()).optional() }).parse(await response.json());
      const area = areaFromAddress(body.address);
      return area ? { area, error: null } : { area: null, error: 'OpenStreetMap could not name a Canadian or US town here. Type your area instead.' };
    } catch {
      return { area: null, error: 'OpenStreetMap location lookup could not be completed. Type your area instead.' };
    }
  });
