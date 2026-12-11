import { Link, useLocation, Outlet } from '@tanstack/react-router';
import { toast } from 'sonner';
import { sharePocketplan } from '@/lib/share';
import { siteUrl } from '@/lib/site';
import { ArrowUpRight, BarChart3, ChartNoAxesCombined, ChevronRight, CircleHelp, ClipboardCheck, FileText, Leaf, LockKeyhole, LogOut, Menu, Plus, Settings, Target, Upload, UserRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useWorkspace } from './workspace';
import { currencies, type Currency } from '@/domain/engine';
import { useAuth } from './auth';

const navigation = [
  { to: '/', label: 'Overview', icon: ChartNoAxesCombined },
  { to: '/transactions', label: 'Transactions', icon: FileText },
  { to: '/report', label: 'Spending report', icon: BarChart3 },
  { to: '/goal', label: 'Savings goal', icon: Target },
  { to: '/commitments', label: 'My commitments', icon: ClipboardCheck },
  { to: '/scorecard', label: 'Monthly check-in', icon: ChartNoAxesCombined },
  { to: '/profile', label: 'Your money profile', icon: UserRound },
] as const;

export function SavingsShell() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  const { transactions, saving, currency, setCurrency } = useWorkspace();
  const { user, signOut } = useAuth();
  const current = navigation.find(n => n.to === location.pathname)?.label ?? (({ '/auth': 'Sign in', '/reset-password': 'Password recovery', '/upload': 'Upload statements', '/settings': 'Settings', '/privacy': 'Privacy policy', '/terms': 'Terms of use', '/help': 'Help' } as Record<string, string>)[location.pathname] ?? 'Page not found');
  const email = user?.email ?? '';
  return <div className="app-shell">
    <aside id="app-sidebar" className={`sidebar ${open ? 'is-open' : ''}`}>
      <Link to="/" className="brand" onClick={() => setOpen(false)}><span className="brand-mark"><Leaf size={22} /></span>Pocketplan<span className="brand-dot">.</span></Link>
      <div className="workspace-label">YOUR PERSONAL SPACE</div>
      <nav aria-label="Main navigation">{navigation.map(({ to, label, icon: Icon }) => <Link key={to} to={to} onClick={() => setOpen(false)} className={`nav-link ${location.pathname === to ? 'active' : ''}`}><Icon size={19} />{label}{location.pathname === to && <span className="nav-active-dot" />}</Link>)}</nav>
      <div className="sidebar-bottom">
        <div className="sidebar-privacy"><LockKeyhole size={20} /><p>Your money. Your business.<span>Statements stay on your device.</span></p></div>
        <Link to="/settings" className={`nav-link ${location.pathname === '/settings' ? 'active' : ''}`}><Settings size={19} />Settings</Link>
        <Link to="/help" onClick={() => setOpen(false)} className={`nav-link ${location.pathname === '/help' ? 'active' : ''}`}><CircleHelp size={19} />Help</Link>
        <Link to={user ? '/settings' : '/auth'} className="sidebar-account" onClick={() => setOpen(false)}><span className="account-avatar">{user ? email.slice(0, 1).toUpperCase() : 'P'}</span><div><strong>{user ? 'Private account' : 'Sample workspace'}</strong><span>{user ? email : 'Sign in to save your records'}</span></div><ChevronRight size={16} /></Link>
      </div>
    </aside>
    {open && <div className="mobile-scrim" onClick={() => setOpen(false)} />}
    <div className="main-column">
      <header className="topbar"><div className="topbar-left"><Button size="icon" variant="ghost" className="mobile-menu" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="app-sidebar" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</Button><span className="breadcrumb"><span className="breadcrumb-root">My workspace</span><ChevronRight size={13} aria-hidden="true" /><strong>{current}</strong></span></div><div className="topbar-actions"><select className="currency-switcher" aria-label="Report currency" value={currency} onChange={event => setCurrency(event.target.value as Currency)}>{currencies.map(item => <option key={item} value={item}>{item}</option>)}</select>{(saving || user || transactions.length > 0) && <span className="sample-badge"><span />{saving ? 'Saving…' : user ? 'Saved privately' : transactions.some(t => !t.sample) ? 'Not saved yet' : 'Sample data'}</span>}{user ? <Button variant="ghost" size="sm" onClick={() => void signOut()}><LogOut size={15} />Sign out</Button> : <Button variant="outline" asChild><Link to="/auth">Sign in <ArrowUpRight /></Link></Button>}</div></header>
      <main className="main-content"><Outlet /></main>
      <footer className="app-footer"><span><LockKeyhole size={12} /> {user ? 'Your records are saved to your private account.' : transactions.some(t => !t.sample) ? 'Not signed in: uploads are kept only until you refresh.' : 'Your raw statements never leave your device.'}</span><nav aria-label="Site links" className="footer-links"><span>© {new Date().getFullYear()} Pocketplan</span><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><Link to="/help">Help</Link><button type="button" className="footer-share" onClick={async () => { const result = await sharePocketplan(navigator); if (result === 'copied') toast.success('Link copied. Thanks for sharing Pocketplan.'); else if (result === 'failed') toast.message(`Share this link: ${siteUrl}`); }}>Share Pocketplan</button><span>Informational only. Not financial advice.</span></nav></footer>
    </div>
  </div>;
}

export function PageHeader({ eyebrow, title, description, upload = false }: { eyebrow: string; title: string; description: string; upload?: boolean }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{upload && <Button asChild size="lg"><Link to="/upload"><Plus size={17} />Upload statements</Link></Button>}</div>;
}

export function EmptyState() {
  const { loadSamples, saving, ready } = useWorkspace();
  return <div className="empty-state"><Upload size={32} /><h2>A fresh start for your savings.</h2><p>Add your statements or explore three months of sample spending.</p><div className="flex flex-wrap justify-center gap-3"><Button asChild><Link to="/upload"><Plus />Upload statements</Link></Button><Button variant="outline" disabled={!ready || saving} onClick={() => void loadSamples()}>Try with sample data</Button></div></div>;
}
