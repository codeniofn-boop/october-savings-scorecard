import { useEffect, useMemo, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Crosshair, MapPin, Pencil, Trash2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { exactMoney, money } from '@/domain/engine';
import { detectAreas, detectHabits, emptyProfile, habitSummary, postalPrefix, roundCoordinates, transportOptions, type MoneyProfile, type ProfileAnswers } from '@/domain/profile';
import { areaFromCoordinatesFn } from '@/lib/location.functions';
import { PageHeader, EmptyState } from './shell';
import { useWorkspace } from './workspace';

const transportLabels: Record<typeof transportOptions[number], string> = { car: 'A car', 'transit-pass': 'A transit pass', both: 'Both', neither: 'Neither' };
const list = (value: string) => value.split(',').map(v => v.trim()).filter(Boolean).slice(0, 20);

export function ProfilePage() {
  const w = useWorkspace();
  const rows = useMemo(() => w.transactions.filter(t => t.currency === w.currency), [w.transactions, w.currency]);
  const areas = useMemo(() => detectAreas(rows), [rows]);
  const habits = useMemo(() => detectHabits(rows, w.currency), [rows, w.currency]);
  const [editing, setEditing] = useState(!w.profile);
  const [homeArea, setHomeArea] = useState<string | null>(w.profile?.homeArea ?? null);
  const [changing, setChanging] = useState(false);
  const [areaText, setAreaText] = useState('');
  const [answers, setAnswers] = useState<ProfileAnswers>(w.profile?.answers ?? {});
  const [postal, setPostal] = useState(w.profile?.answers.postalPrefix ?? '');
  const [stores, setStores] = useState((w.profile?.answers.reachableStores ?? []).join(', '));
  const [keep, setKeep] = useState((w.profile?.answers.wontGiveUp ?? []).join(', '));
  const [device, setDevice] = useState<{ lat: number; lon: number } | null>(w.profile?.roundedLocation ?? null);
  const [saveDevice, setSaveDevice] = useState(Boolean(w.profile?.roundedLocation));
  const [geoStatus, setGeoStatus] = useState('');
  const [deviceArea, setDeviceArea] = useState<string | null>(null);
  const nameArea = useServerFn(areaFromCoordinatesFn);
  const stayInForm = useRef(false);
  // The saved profile can arrive after this page opens: copy it into the form whenever it changes, so Edit never starts from blanks.
  useEffect(() => {
    const p = w.profile;
    if (stayInForm.current) stayInForm.current = false; else setEditing(!p);
    setHomeArea(p?.homeArea ?? null);
    setAnswers(p?.answers ?? {});
    setPostal(p?.answers.postalPrefix ?? '');
    setStores((p?.answers.reachableStores ?? []).join(', '));
    setKeep((p?.answers.wontGiveUp ?? []).join(', '));
    setDevice(p?.roundedLocation ?? null);
    setSaveDevice(Boolean(p?.roundedLocation));
  }, [w.profile]);

  if (!rows.length) return <><PageHeader eyebrow="MADE FOR YOU, ON YOUR DEVICE" title="Your money profile" description="Upload statements or load samples to build your profile." /><EmptyState /></>;

  function useDeviceLocation() {
    if (!('geolocation' in navigator)) { setGeoStatus('Your browser does not offer location.'); return; }
    setGeoStatus('Asking your browser for permission…');
    navigator.geolocation.getCurrentPosition(position => {
      const rounded = roundCoordinates(position.coords.latitude, position.coords.longitude);
      setDevice(rounded); setDeviceArea(null);
      setGeoStatus('Rounded to about 1 km. Looking up the town name on OpenStreetMap…');
      void nameArea({ data: rounded }).then(result => {
        setDeviceArea(result.area);
        setGeoStatus(result.area ? 'Rounded to about 1 km. The point itself is not saved unless you tick the box below.' : result.error ?? 'Type your area instead.');
      }).catch(() => setGeoStatus('OpenStreetMap could not name this location. Type your area instead.'));
    },
      () => setGeoStatus('Location permission was not given. Nothing was shared.'), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  }
  async function save(area: string | null = homeArea, stayEditing = false) {
    const prefix = postal.trim() ? postalPrefix(postal) : null;
    const next: MoneyProfile = { ...emptyProfile, homeArea: area, secondArea: areas.second?.area ?? null,
      trips: areas.trips.map(({ area, start, end, purchases }) => ({ area, start, end, purchases })), habits: habitSummary(habits),
      answers: { ...(answers.householdSize ? { householdSize: answers.householdSize } : {}), ...(answers.transport ? { transport: answers.transport } : {}), ...(prefix ? { postalPrefix: prefix } : {}),
        ...(list(stores).length ? { reachableStores: list(stores) } : {}), ...(list(keep).length ? { wontGiveUp: list(keep) } : {}) },
      roundedLocation: saveDevice && device ? device : null };
    const ok = await w.saveProfile(next);
    if (!ok) stayInForm.current = false;
    else if (!stayEditing) setEditing(false);
  }
  // Choosing an area saves it straight away; the rest of the form still waits for "Save profile summary".
  function chooseArea(area: string | null) { setHomeArea(area); setChanging(false); stayInForm.current = true; void save(area, true); }
  const saved = w.profile;
  return <>
    <PageHeader eyebrow="MADE FOR YOU, ON YOUR DEVICE" title="Your money profile" description="Worked out from your statements in this browser. Only the summary you save below is kept — never your statements." />
    {saved && !editing && <section className="settings-section" aria-label="Saved profile"><div className="section-heading"><h2 className="flex items-center gap-2"><UserRound size={19} />What’s saved{w.isAuthenticated ? ' to your account' : ' in this session'}</h2><div className="flex gap-2"><Button variant="outline" onClick={() => setEditing(true)}><Pencil />Edit</Button><Button variant="outline" disabled={w.saving} onClick={() => void w.deleteProfile()}><Trash2 />Delete</Button></div></div>
      <ul className="text-sm space-y-1"><li>Home area: <strong>{saved.homeArea ?? 'Not set'}</strong></li><li>Possible second area: {saved.secondArea ?? 'None'}</li><li>Trips: {saved.trips.length ? saved.trips.map(t => `${t.area} (${t.start} to ${t.end}, ${t.purchases} purchases)`).join('; ') : 'None'}</li>
        <li>Habit summaries: {saved.habits.length ? saved.habits.map(h => h.title).join('; ') : 'None'}</li><li>Household size: {saved.answers.householdSize ?? 'Skipped'}</li><li>Getting around: {saved.answers.transport ? transportLabels[saved.answers.transport] : 'Skipped'}</li>
        <li>Approximate postal code: {saved.answers.postalPrefix ?? 'Skipped'}</li><li>Stores you can reach: {saved.answers.reachableStores?.join(', ') ?? 'Skipped'}</li><li>Won’t give up: {saved.answers.wontGiveUp?.join(', ') ?? 'Skipped'}</li><li>Rounded device location: {saved.roundedLocation ? `${saved.roundedLocation.lat}, ${saved.roundedLocation.lon}` : 'Not saved'}</li></ul></section>}
    {editing && <>
      <section className="settings-section" aria-label="Where you shop"><h2 className="flex items-center gap-2"><MapPin size={19} />Where you shop</h2>
        {areas.home && !homeArea && !changing && <div className="city-hint"><span>Looks like you mostly shop around <strong>{areas.home.area}</strong> ({areas.home.purchases} purchases · {areas.home.confidence} confidence)</span><div className="flex gap-2"><Button size="sm" onClick={() => chooseArea(areas.home?.area ?? null)}>Use this</Button><Button size="sm" variant="outline" onClick={() => { setChanging(true); setAreaText(areas.home?.area ?? ''); }}>Change</Button></div></div>}
        {!areas.home && !homeArea && !changing && <p className="text-sm">We couldn’t tell a usual area from your statements. <Button variant="link" className="px-1" onClick={() => setChanging(true)}>Enter one</Button></p>}
        {homeArea && !changing && <p className="text-sm">Home area: <strong>{homeArea}</strong>{w.saving ? ' · saving…' : saved?.homeArea === homeArea ? ' · saved' : ''} <Button variant="link" className="px-1" onClick={() => { setChanging(true); setAreaText(homeArea); }}>Change</Button><Button variant="link" className="px-1" onClick={() => chooseArea(null)}>Remove</Button></p>}
        {changing && <form className="location-form" onSubmit={e => { e.preventDefault(); const v = areaText.trim(); chooseArea(v.length >= 2 ? v.slice(0, 120) : null); }}><label>Your area<input aria-label="Your area" value={areaText} onChange={e => setAreaText(e.target.value)} maxLength={120} placeholder="e.g. Etobicoke, ON" /></label><Button type="submit">Confirm area</Button></form>}
        {areas.second && <p className="text-sm mt-3">Possible second area (work or commute): <strong>{areas.second.area}</strong> · {areas.second.purchases} purchases · {areas.second.confidence} confidence</p>}
        {areas.trips.length > 0 && <div className="text-sm mt-3"><strong>Trips</strong><ul className="list-disc pl-5">{areas.trips.map(t => <li key={t.area}>{t.area}: {t.start} to {t.end} · {t.purchases} purchases · {t.confidence} confidence</li>)}</ul></div>}
        <p className="text-xs text-muted-foreground mt-3">These are guesses from store descriptions, not facts. Online, travel and one-off purchases count less than everyday groceries, gas, coffee and pharmacy stops.</p>
        <div className="mt-4"><Button variant="outline" onClick={useDeviceLocation}><Crosshair />Use my current location</Button>{geoStatus && <p role="status" className="text-xs text-muted-foreground mt-2">{geoStatus}</p>}
          {deviceArea && deviceArea !== homeArea && <div className="city-hint mt-2"><span>Looks like you’re in <strong>{deviceArea}</strong></span><Button size="sm" onClick={() => chooseArea(deviceArea)}>Use this as my home area</Button></div>}
          {device && <label className="flex items-center gap-2 text-sm mt-2"><input type="checkbox" checked={saveDevice} onChange={e => setSaveDevice(e.target.checked)} />Save this rounded location ({device.lat}, {device.lon}) to my profile</label>}</div>
      </section>
      <section className="settings-section" aria-label="Quick questions"><h2>Quick questions</h2><p className="text-xs text-muted-foreground mb-3">All optional — skip any of them. Answers only remove swaps that don’t fit you.</p>
        <div className="location-fields">
          <label>Household size<input aria-label="Household size" type="number" min={1} max={12} value={answers.householdSize ?? ''} onChange={e => { const v = Math.round(Number(e.target.value)); setAnswers(({ householdSize: _h, ...a }) => v >= 1 && v <= 12 ? { ...a, householdSize: v } : a); }} /></label>
          <label>How do you get around?<select aria-label="How do you get around?" value={answers.transport ?? ''} onChange={e => { const v = transportOptions.find(o => o === e.target.value); setAnswers(({ transport: _t, ...a }) => v ? { ...a, transport: v } : a); }}><option value="">Skip</option>{transportOptions.map(o => <option key={o} value={o}>{transportLabels[o]}</option>)}</select></label>
          <label>Approximate home postal code<input aria-label="Approximate home postal code" value={postal} maxLength={7} placeholder="e.g. M9W" onChange={e => setPostal(e.target.value)} /></label>
          <label>Stores you can easily reach<input aria-label="Stores you can easily reach" value={stores} placeholder="e.g. No Frills, Costco" onChange={e => setStores(e.target.value)} /></label>
          <label>Things you won’t give up<input aria-label="Things you won’t give up" value={keep} placeholder="e.g. Tim Hortons" onChange={e => setKeep(e.target.value)} /></label>
        </div>
        <p className="text-xs text-muted-foreground mt-2">Only the first three characters of a postal code are kept, and it is never sent to the AI report.</p>
      </section>
    </>}
    <section className="settings-section" aria-label="Habits"><h2>Habits we noticed</h2><p className="text-xs text-muted-foreground mb-3">Spending patterns only. We never guess health, religion, sexuality, politics or other personal traits, and skip sensitive merchants entirely.</p>
      {habits.length ? <ul className="space-y-3">{habits.map(h => <li key={h.id}><details><summary className="cursor-pointer"><strong>{h.title}</strong> — {h.detail}</summary><ul className="text-xs mt-2 space-y-1 pl-4">{rows.filter(t => h.transactionIds.includes(t.id)).slice(0, 30).map(t => <li key={t.id}>{t.date} · {t.description} · {exactMoney(t.amount, w.currency)}</li>)}</ul></details></li>)}</ul> : <p className="text-sm">No clear habits yet.</p>}
    </section>
    {editing && <div className="flex gap-3"><Button disabled={w.saving} onClick={() => void save()}>Save profile summary</Button>{saved && <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}</div>}
  </>;
}
