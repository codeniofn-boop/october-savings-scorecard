import { lazy, Suspense } from 'react';
import { money as formatMoney } from '@/domain/engine';
import { useReport } from './workspace';

// The drawing waits for the chart library; the legend, totals and fixed-size frame show straight away.
const ChartCanvas = lazy(() => import('./chart-canvas'));

export function SpendingChart() {
  const report = useReport();
  const money = (value: number) => formatMoney(value, report.currency);
  const top = report.byCategory.filter(c => c.monthly > 0).slice(0, 5);
  const rest = report.byCategory.filter(c => c.monthly > 0).slice(5).reduce((s, c) => s + c.monthly, 0);
  const data = [...top.map(c => ({ name: c.name, value: c.monthly })), ...(rest ? [{ name: 'Everything else', value: rest }] : [])];
  return <div className="spending-chart-layout">
    <div className="donut-wrap" role="img" aria-label={`Monthly spending by category: ${data.map(d => `${d.name} ${money(d.value)}`).join(', ')}`}>
      <div aria-hidden="true" className="h-full w-full"><Suspense fallback={null}><ChartCanvas kind="donut" data={data} money={money} /></Suspense></div>
      <div className="donut-center"><span>Monthly spending</span><strong>{money(report.spending)}</strong></div>
    </div>
    <div className="chart-legend">{data.map((d, i) => <div className="legend-row" key={d.name}><span className={`chart-dot chart-${i + 1}`} /><span>{d.name}</span><strong>{money(d.value)}</strong><small>{report.spending ? Math.round(d.value / report.spending * 100) : 0}%</small></div>)}</div>
  </div>;
}

export function SavingsChart() {
  const report = useReport();
  const money = (value: number) => formatMoney(value, report.currency);
  return <div className="savings-chart" role="img" aria-label={`Money left after spending each month: ${report.monthly.map(m => `${m.name} ${money(m.saved)}`).join(', ')}`}>
    <div aria-hidden="true" className="h-full w-full"><Suspense fallback={null}><ChartCanvas kind="bars" data={report.monthly} money={money} /></Suspense></div>
  </div>;
}
