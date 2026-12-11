import { fixedCategories, type Transaction } from './engine';

const shiftMonth = (month: string, by: number) => { const d = new Date(`${month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };

/** One after-payday rule shared by the Spending report and the money profile: flexible spending in the five days from each deposit versus an even daily pace. Fixed bills (rent, utilities, subscriptions, fees) are left out: paying rent on payday is not a habit. */
export function afterPaydaySpending(rows: Pick<Transaction, 'id' | 'date' | 'amount' | 'category'>[], first: string, last: string) {
  const windowDays = new Set<string>();
  for (const payday of rows.filter(t => t.amount > 0 && t.category === 'income').map(t => t.date)) {
    for (let offset = 0; offset < 5; offset++) {
      const date = new Date(`${payday}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + offset);
      const key = date.toISOString().slice(0, 10);
      if (key.slice(0, 7) >= first && key.slice(0, 7) <= last) windowDays.add(key);
    }
  }
  if (!windowDays.size) return null;
  const spending = rows.filter(t => t.amount < 0 && !fixedCategories.includes(t.category));
  const total = spending.reduce((sum, t) => sum - t.amount, 0);
  const inWindow = spending.filter(t => windowDays.has(t.date));
  const windowSpending = inWindow.reduce((sum, t) => sum - t.amount, 0);
  const days = Math.round((Date.parse(`${shiftMonth(last, 1)}-01`) - Date.parse(`${first}-01`)) / 86400000);
  const expected = Math.round(total * windowDays.size / days);
  return { windowSpending, expected, excess: Math.max(0, windowSpending - expected), transactionIds: inWindow.map(t => t.id) };
}
