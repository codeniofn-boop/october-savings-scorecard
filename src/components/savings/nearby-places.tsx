import { useMemo, useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { MapPin, Search, X, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { defaultLocationCountry, detectUsualCity, gasSavings, type NearbyPlace, type PlaceKind } from '@/domain/location';
import { money, type Currency, type Transaction } from '@/domain/engine';
import { findLocationFn, nearbyPlacesFn } from '@/lib/location.functions';

const kinds: Record<PlaceKind, string> = { groceries: 'Grocery stores', gas: 'Gas stations', gym: 'Gyms', coffee: 'Coffee shops', pharmacy: 'Pharmacies' };
const loadFailure = (kind: PlaceKind) => `Couldn't load ${kinds[kind].toLowerCase()} right now — try again`;

function GasCost({ currency }: { currency: Currency }) {
  const [values, setValues] = useState({ current: '', alternative: '', litres: '', trips: '', extraKm: '', consumption: '' });
  const result = Object.values(values).every(value => value !== '') ? gasSavings({ currentPriceCents: Number(values.current) * 100,
    alternativePriceCents: Number(values.alternative) * 100, litresMonthly: Number(values.litres), tripsMonthly: Number(values.trips),
    extraRoundTripKm: Number(values.extraKm), litresPer100Km: Number(values.consumption) }) : null;
  const fields = [ ['current', `Current price (${currency}/L)`], ['alternative', `This station’s checked price (${currency}/L)`], ['litres', 'Litres bought / month'],
    ['trips', 'Fill-up trips / month'], ['extraKm', 'Extra driving km / round trip'], ['consumption', 'Your vehicle’s L / 100 km'] ] as const;
  return <details className="gas-cost"><summary>Compare gas savings after extra driving</summary><div className="location-fields">{fields.map(([key, label]) => <label key={key}>{label}<input aria-label={label} type="number" min="0" step={key === 'trips' ? '1' : '0.01'} value={values[key]} onChange={e => setValues(previous => ({ ...previous, [key]: e.target.value }))} /></label>)}</div>
    <p className="text-xs text-muted-foreground mt-3">Enter checked fuel prices and extra road distance versus your usual station. Map distances are straight-line, not driving routes. This estimate excludes wear, tolls and your time.</p>
    {result && <div className="gas-result" role="status"><span>Gross: <strong>{money(result.grossMonthly, currency)}/month</strong></span><span>Extra fuel: <strong>{money(result.extraDrivingMonthly, currency)}/month</strong></span><span>Net: <strong>{money(result.netMonthly, currency)}/month · {money(result.netYearly, currency)}/year</strong></span>{result.netMonthly <= 0 && <span>No positive saving after extra fuel.</span>}</div>}
  </details>;
}

export function NearbyList({ places, currency }: { places: NearbyPlace[]; currency: Currency }) {
  return <div className="nearby-list">{places.map(place => <div className="nearby-place" key={place.id}>
    <div className="nearby-place-heading"><div><a href={place.url} target="_blank" rel="noopener noreferrer" className="text-primary font-semibold">{place.name}<ExternalLink size={12} /></a>{place.address && <p>{place.address}</p>}</div><span>{place.distanceKm.toFixed(1)} km straight-line</span></div>
    <div className="nearby-place-badges">{place.usuallyCheaper && <span className="success-badge">usually cheaper</span>}<span className="warning-badge">check current price</span></div>{place.kind === 'gas' && <GasCost currency={currency} />}
  </div>)}</div>;
}

export function LocationPanel({ transactions, currency, onPlaces }: { transactions: Transaction[]; currency: Currency; onPlaces: (places: NearbyPlace[] | null) => void }) {
  const hint = useMemo(() => detectUsualCity(transactions.filter(t => t.currency === currency && !t.sample)), [transactions, currency]);
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState<'ca' | 'us'>(defaultLocationCountry);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<PlaceKind>('groceries');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locate = useServerFn(findLocationFn);
  const nearby = useServerFn(nearbyPlacesFn);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setPlaces([]); setLabel(''); onPlaces(null);
    try {
      let response;
      try {
        response = await locate({ data: { query, country } });
      } catch {
        setError('OpenStreetMap location lookup could not be completed. Try again later.');
        return;
      }
      if (!response.location) { setError(response.error ?? 'Location could not be found.'); return; }
      setLabel(response.location.label);
      let result;
      try {
        result = await nearby({ data: { lat: response.location.lat, lon: response.location.lon } });
      } catch {
        setError(loadFailure(kind));
        return;
      }
      if (result.error) { setError(loadFailure(kind)); return; }
      setPlaces(result.places); onPlaces(result.places);
    } finally { setBusy(false); }
  }
  const filtered = places.filter(place => place.kind === kind).slice(0, 12);
  return <section className="location-section" aria-label="Optional location"><div className="section-heading"><h2 className="flex items-center gap-2"><MapPin size={19} />Nearby alternatives</h2>{label && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setLabel(''); setPlaces([]); setQuery(''); setError(''); onPlaces(null); }}><X />Remove location</Button>}</div>
    <p className="text-xs text-muted-foreground mb-4">Optional. Your city or postal code goes to OpenStreetMap’s Nominatim; the resulting coordinates go to the Overpass server used (overpass-api.de first, maps.vk.com only as a backup). Statements stay private. Successful nearby results are cached for 24 hours; location is not saved to your account.</p>
    {hint && <div className="city-hint"><span>Possible usual city: <strong>{hint.city}</strong> · found in {hint.matches} purchases</span><Button variant="outline" size="sm" disabled={busy} onClick={() => setQuery(hint.city)}>Use this city</Button></div>}
    <form onSubmit={submit} className="location-form"><label>City or postal code<input aria-label="City or postal code" value={query} onChange={e => setQuery(e.target.value)} maxLength={80} minLength={2} required placeholder="Optional" disabled={busy} /></label><label>Country<select aria-label="Location country" value={country} onChange={e => setCountry(e.target.value === 'ca' ? 'ca' : 'us')} disabled={busy}><option value="ca">Canada</option><option value="us">United States</option></select></label><Button type="submit" disabled={busy}><Search />{busy ? 'Finding places…' : 'Find nearby places'}</Button></form>
    {error && <p className="warning-banner" role="alert">{error}</p>}
    {label && !error && !busy && <><p className="location-label">{label} · Stores within 3 km · Gas stations within 5 km of the map’s city/postal-code point</p><label className="location-kind">Place type<select aria-label="Nearby place type" value={kind} onChange={e => setKind(e.target.value as PlaceKind)}>{Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label><p className="location-price-note">“Usually cheaper” is limited to known swap-table matches. Every place still needs a current-price check; no other place is claimed to be cheaper.</p><NearbyList places={filtered} currency={currency} />{!filtered.length && <p className="text-xs text-muted-foreground my-4">OpenStreetMap returned no named {kinds[kind].toLowerCase()} for this search. Try another city or postal code; no places are invented.</p>}<p className="location-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> · Map entries may be incomplete or outdated. Check opening hours and current prices.</p></>}
  </section>;
}
