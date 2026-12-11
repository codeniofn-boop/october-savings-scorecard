import { Info, TriangleAlert } from 'lucide-react';
import { coverageNotice } from '@/domain/coverage';
import { useReport } from './workspace';

/** Says how the monthly averages were worked out whenever the statements don't cover three complete months. */
export function CoverageNote() {
  const report = useReport();
  const notice = coverageNotice(report.coverage);
  if (!notice) return null;
  const warning = notice.tone === 'warning';
  return <div className={warning ? 'warning-banner' : 'info-banner'} role={warning ? 'alert' : 'status'} data-testid="coverage-note">{warning ? <TriangleAlert size={17} className="shrink-0" /> : <Info size={17} className="shrink-0" />}<span>{notice.text}</span></div>;
}
