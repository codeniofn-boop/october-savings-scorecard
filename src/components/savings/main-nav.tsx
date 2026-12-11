// The main menu, grouped into the four things people do here. Every page keeps its own address.
import { Link } from '@tanstack/react-router';
import { BarChart3, CalendarCheck, ChartNoAxesCombined, ClipboardCheck, FileText, Target, Upload, UserRound, type LucideIcon } from 'lucide-react';

type NavItem = { to: '/' | '/scorecard' | '/report' | '/commitments' | '/goal' | '/upload' | '/transactions' | '/profile'; label: string; icon: LucideIcon };
type NavGroup = { label: string; items: readonly NavItem[] };

export const navigationGroups: readonly NavGroup[] = [
  { label: 'This month', items: [
    { to: '/', label: 'Overview', icon: ChartNoAxesCombined },
    { to: '/scorecard', label: 'Monthly check-in', icon: CalendarCheck },
  ] },
  { label: 'Plan', items: [
    { to: '/report', label: 'Spending report', icon: BarChart3 },
    { to: '/commitments', label: 'My commitments', icon: ClipboardCheck },
  ] },
  { label: 'Progress', items: [
    { to: '/goal', label: 'Savings goal', icon: Target },
  ] },
  { label: 'Your data', items: [
    { to: '/upload', label: 'Upload statements', icon: Upload },
    { to: '/transactions', label: 'Transactions', icon: FileText },
    { to: '/profile', label: 'Money profile', icon: UserRound },
  ] },
];

export const navigationLabel = (pathname: string) => navigationGroups.flatMap(g => g.items).find(i => i.to === pathname)?.label;

export function MainNav({ pathname, onNavigate }: { pathname: string; onNavigate: () => void }) {
  return <nav aria-label="Main navigation" className="main-nav">
    {navigationGroups.map(group => {
      const id = `nav-${group.label.toLowerCase().replace(/\s+/g, '-')}`;
      return <div key={group.label} className="nav-group">
        <div id={id} className="nav-group-label">{group.label}</div>
        <ul aria-labelledby={id}>
          {group.items.map(({ to, label, icon: Icon }) => {
            const active = pathname === to;
            return <li key={to}><Link to={to} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={`nav-link ${active ? 'active' : ''}`}><Icon size={19} aria-hidden="true" />{label}{active && <span className="nav-active-dot" />}</Link></li>;
          })}
        </ul>
      </div>;
    })}
  </nav>;
}
