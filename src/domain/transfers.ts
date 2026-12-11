// Money people send you back by e-Transfer offsets the e-Transfers you sent that month
// (friends paying you back, a roommate's share of rent). Anything received beyond what
// was sent that month still counts as income. Saved rows are never changed: this view is
// used only for reports, the check-in, the Overview and the money profile.
import type { Transaction } from './engine';
import { personToPerson } from './merchant';

export function netPersonalTransfers(rows: Transaction[]): Transaction[] {
  const groups = new Map<string, { received: Transaction[]; sent: Transaction[] }>();
  for (const t of rows) {
    if (t.excluded || !personToPerson.test(t.description)) continue;
    if (t.amount > 0 && t.category !== 'income') continue;
    const key = `${t.currency ?? 'USD'}|${t.date.slice(0, 7)}`;
    const group = groups.get(key) ?? { received: [], sent: [] };
    if (t.amount > 0) group.received.push(t); else if (t.amount < 0) group.sent.push(t);
    groups.set(key, group);
  }
  const changed = new Map<string, Transaction>();
  for (const { received, sent } of groups.values()) {
    if (!received.length || !sent.length) continue;
    const offset = Math.min(received.reduce((s, t) => s + t.amount, 0), sent.reduce((s, t) => s - t.amount, 0));
    // Everyday e-Transfers are offset before rent, larger payments first.
    let left = offset;
    for (const t of [...sent].sort((a, b) => Number(a.category !== 'other') - Number(b.category !== 'other') || a.amount - b.amount)) {
      const cut = Math.min(left, -t.amount); if (!cut) break;
      changed.set(t.id, cut === -t.amount ? { ...t, excluded: true } : { ...t, amount: t.amount + cut });
      left -= cut;
    }
    let used = offset;
    for (const t of [...received].sort((a, b) => a.date.localeCompare(b.date))) {
      const take = Math.min(used, t.amount); if (!take) break;
      changed.set(t.id, take === t.amount ? { ...t, excluded: true } : { ...t, amount: t.amount - take });
      used -= take;
    }
  }
  return changed.size ? rows.map(t => changed.get(t.id) ?? t) : rows;
}
