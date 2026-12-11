import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { MapPin, Search, X, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { defaultLocationCountry, detectUsualCity, gasSavings, type Coordinates, type NearbyPlace, type PlaceKind } from '@/domain/location';
import { money, type Currency, type Transaction } from '@/domain/engine';
import { findLocationFn, nearbyPlacesFn } from '@/lib/location.functions';
import { tooManySearchesMessage } from '@/domain/limits';
import { countryForArea } from '@/domain/profile';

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

export function LocationPanel({ transactions, currency, onPlaces, onCity, homeArea = null, noCar = false }: { transactions: Transaction[]; currency: Currency; onPlaces: (places: NearbyPlace[] | null) => void; onCity?: (city: string | null) => void; homeArea?: string | null; noCar?: boolean }) {
  const hint = useMemo(() => detectUsualCity(transactions.filter(t => t.currency === currency && !t.sample)), [transactions, currency]);
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState<'ca' | 'us'>(defaultLocationCountry);
  const [location, setLocation] = useState<(Coordinates & { label: string; query: string; country: string }) | null>(null);
  const [kind, setKind] = useState<PlaceKind>('groceries');
  const kindOptions = Object.entries(kinds).filter(([key]) => !(noCar && key === 'gas'));
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const results = useRef(new Map<string, { expiresAt: number; places: NearbyPlace[] }>());
  const locate = useServerFn(findLocationFn);
  const nearby = useServerFn(nearbyPlacesFn);
  const locationKey = (origin: Coordinates) => `${origin.lat.toFixed(5)},${origin.lon.toFixed(5)}:`;
  function publishResults(origin: Coordinates) {
    onPlaces([...results.current.entries()].filter(([key, value]) => key.startsWith(locationKey(origin)) && value.expiresAt > Date.now()).flatMap(([, value]) => value.places));
  }
  // Each search gets a number; a cancelled or replaced search ignores its late answer.
  const runId = useRef(0);
  const [stage, setStage] = useState<'locating' | 'searching' | null>(null);
  const [cancelled, setCancelled] = useState(false);
  function cancel() {
    runId.current += 1;
    setBusy(false); setStage(null); setCancelled(true);
  }
  async function search(origin: Coordinates, selectedKind: PlaceKind, id = ++runId.current) {
    setError(''); setPlaces([]); setSearched(false); setCancelled(false);
    const key = `${locationKey(origin)}${selectedKind}`;
    const cached = results.current.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      setPlaces(cached.places); setSearched(true); publishResults(origin); setBusy(false);
      return;
    }
    setBusy(true); setStage('searching');
    try {
      const result = await nearby({ data: { lat: origin.lat, lon: origin.lon, kind: selectedKind } });
      if (id !== runId.current) return;
      if (result.error) { setError(result.error === tooManySearchesMessage ? result.error : loadFailure(selectedKind)); return; }
      results.current.set(key, { expiresAt: Date.now() + 24 * 60 * 60 * 1000, places: result.places });
      setPlaces(result.places); setSearched(true); publishResults(origin);
    } catch {
      if (id === runId.current) setError(loadFailure(selectedKind));
    } finally { if (id === runId.current) { setBusy(false); setStage(null); } }
  }
  const autoSearched = useRef<string | null>(null);
  useEffect(() => {
    // The confirmed home area from the money profile starts the search automatically.
    if (!homeArea || autoSearched.current === homeArea || location || busy) return;
    autoSearched.current = homeArea;
    const areaCountry = countryForArea(homeArea);
    setQuery(homeArea); setCountry(areaCountry);
    void run(homeArea, areaCountry);
    // run() is recreated every render; the ref above makes this fire once per home area.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeArea, location, busy]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    await run(query, country);
  }
  async function run(text: string, chosen: 'ca' | 'us') {
    if (location && location.query === text.trim() && location.country === chosen) {
      await search(location, kind);
      return;
    }
    const id = ++runId.current;
    setBusy(true); setStage('locating'); setCancelled(false); setError(''); setPlaces([]); setSearched(false); setLocation(null); onPlaces(null); onCity?.(null);
    try {
      const response = await locate({ data: { query: text, country: chosen } });
      if (id !== runId.current) return;
      if (!response.location) { setError(response.error ?? "We couldn't find that place. Check the spelling or try a postal code."); return; }
      const found = { ...response.location, query: text.trim(), country: chosen };
      setLocation(found); onCity?.(response.location.city ?? null);
      await search(found, kind, id);
    } catch {
      if (id === runId.current) setError("We couldn't reach the map service. Check your connection and try again.");
    } finally { if (id === runId.current) { setBusy(false); setStage(null); } }
  }
  function selectKind(value: string) {
    if (!(value in kinds) || (noCar && value === 'gas')) return;
    const selected = value as PlaceKind;
    setKind(selected);
    if (location) void search(location, selected);
  }
  const filtered = places.filter(place => place.kind === kind).slice(0, 12);
  return <section className="location-section" aria-label="Optional location"><div className="section-heading"><h2 className="flex items-center gap-2"><MapPin size={19} />Nearby alternatives</h2>{location && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setLocation(null); setPlaces([]); setQuery(''); setError(''); setSearched(false); onPlaces(null); onCity?.(null); }}><X />Remove location</Button>}</div>
    <p className="text-xs text-muted-foreground mb-4">Optional. The city or postal code you type is looked up on OpenStreetMap to find nearby places. Your statements never leave your device, and the location isn't saved to your account.</p>
    {homeArea && <p className="text-xs text-muted-foreground mb-3">Using your confirmed home area from your money profile: <strong>{homeArea}</strong></p>}{hint && !homeArea && <div className="city-hint"><span>Looks like you shop around <strong>{hint.city}</strong> · found in {hint.matches} purchases</span><Button variant="outline" size="sm" disabled={busy} onClick={() => setQuery(hint.city)}>Use this city</Button></div>}
    <form onSubmit={submit} className="location-form"><label>City or postal code<input aria-label="City or postal code" value={query} onChange={e => setQuery(e.target.value)} maxLength={80} minLength={2} required placeholder="Optional" disabled={busy} /></label><label>Country<select aria-label="Location country" value={country} onChange={e => setCountry(e.target.value === 'ca' ? 'ca' : 'us')} disabled={busy}><option value="ca">Canada</option><option value="us">United States</option></select></label><Button type="submit" disabled={busy}><Search />{busy ? 'Searching…' : 'Find nearby places'}</Button></form>
    <label className="location-kind">Place type<select aria-label="Nearby place type" value={kind} onChange={e => selectKind(e.target.value)} disabled={busy}>{kindOptions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
    {busy && <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground my-4"><span>{stage === 'locating' ? 'Step 1 of 2: finding your area…' : `Step 2 of 2: searching nearby ${kinds[kind].toLowerCase()}… this can take up to 30 seconds`}</span><Button type="button" variant="outline" size="sm" onClick={cancel}>Cancel</Button></div>}
    {cancelled && !busy && <p role="status" className="text-sm text-muted-foreground my-4">Search cancelled. Change the place or type and search again.</p>}
    {error && <p className="warning-banner" role="alert">{error}</p>}
    {location && <p className="location-label">{location.label} · {kind === 'gas' ? 'Gas stations within 5 km' : `${kinds[kind]} within 3 km`} of this area</p>}
    {location && !error && !busy && searched && <><p className="location-price-note">“Usually cheaper” marks well-known lower-price chains. Check current prices before you switch.</p><NearbyList places={filtered} currency={currency} />{!filtered.length && <p className="text-xs text-muted-foreground my-4">No {kinds[kind].toLowerCase()} found nearby. Try another city or postal code.</p>}<p className="location-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> · Map entries may be incomplete or outdated. Check opening hours and current prices.</p></>}
  </section>;
}
