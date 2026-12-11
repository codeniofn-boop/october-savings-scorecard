import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, CheckCircle2, Download, Leaf, LockKeyhole, LogOut, Mail, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useAuth } from './auth';
import { useWorkspace } from './workspace';
import { PageHeader } from './shell';
import { useServerFn } from '@tanstack/react-start';
import { deleteAccountFn, exportDataFn } from '@/lib/savings.functions';
import { exportFileName, transactionsCsv } from '@/domain/export';
import { categoryLabels } from '@/domain/engine';
import { displayMerchantName } from '@/domain/merchant';

function saveFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AuthPage() {
  const { user, ready, signOut } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        if (error) throw error;
        setMessage('Check your email for a secure password reset link.');
        return;
      }
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage('Check your email to confirm your account, then return here to sign in.');
          setMode('signin');
          setPassword('');
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      toast.success('Welcome to your private savings workspace.');
      await navigate({ to: '/' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'We could not complete that account request.');
    } finally {
      setBusy(false);
    }
  }

  if (ready && user) {
    return <><PageHeader eyebrow="YOUR PRIVATE ACCOUNT" title="You’re signed in." description="Your savings records are saved to this account." /><div className="auth-layout"><div className="auth-panel"><span className="auth-leaf"><CheckCircle2 size={31} /></span><h2>{user.email}</h2><p className="auth-copy">Uploads, goals, commitments, and scorecards now stay after a refresh.</p><Button className="w-full mt-5" asChild><Link to="/">Open my workspace<ArrowRight /></Link></Button><Button variant="outline" className="w-full mt-3" onClick={() => void signOut()}><LogOut />Sign out</Button></div></div></>;
  }

  const title = mode === 'signup' ? 'Start your savings story.' : mode === 'forgot' ? 'Recover your account.' : 'Welcome back.';
  return <><PageHeader eyebrow="A SPACE THAT’S JUST YOURS" title={title} description="Your numbers, your goals, your next small step." /><div className="auth-layout"><div className="auth-panel"><span className="auth-leaf"><Leaf size={31} /></span><h2>{mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Sign in to Pocketplan'}</h2><p className="auth-copy">{mode === 'forgot' ? 'We’ll email you a secure link to choose a new password.' : 'Email and password only. No extra profile or bank login required.'}</p><form className="auth-form" onSubmit={submit}><label>Email address<div className="input-with-icon"><Mail size={17} /><input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></div></label>{mode !== 'forgot' && <label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} value={password} onChange={event => setPassword(event.target.value)} required /><small>{mode === 'signup' ? 'Use at least 8 characters.' : ''}</small></label>}<Button size="lg" className="w-full" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'signup' ? 'Create my account' : mode === 'forgot' ? 'Email me a reset link' : 'Sign in'}<ArrowRight /></Button>{mode === 'signup' && <p className="mt-3 text-center text-xs text-muted-foreground">By creating an account you agree to the <Link className="underline" to="/terms">Terms</Link> and <Link className="underline" to="/privacy">Privacy policy</Link>.</p>}</form>{message && <div className="success-panel mt-5" role="status"><CheckCircle2 size={21} /><p>{message}</p></div>}{mode === 'signin' && <Button variant="link" className="w-full mt-3" onClick={() => { setMode('forgot'); setMessage(''); }}>Forgot your password?</Button>}<Button variant="link" className="w-full mt-2" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setMessage(''); }}>{mode === 'signup' ? 'Already have an account? Sign in' : 'New here? Create an account'}</Button><Button variant="ghost" className="w-full mt-3" asChild><Link to="/">Explore the sample workspace</Link></Button><p className="auth-footnote"><LockKeyhole size={13} />Statements are parsed on your device. Raw files are never uploaded.</p></div></div></>;
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [valid, setValid] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValid(new URLSearchParams(window.location.hash.replace(/^#/, '')).get('type') === 'recovery');
    setChecked(true);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Your password is updated. Welcome back.');
    await navigate({ to: '/' });
  }

  return <><PageHeader eyebrow="ACCOUNT RECOVERY" title="A fresh start for your password." description="Choose a new password for your private Pocketplan account." /><div className="auth-layout"><div className="auth-panel">{!checked ? <p>Checking your recovery link…</p> : !valid ? <><LockKeyhole size={28} /><h2>This recovery link isn’t valid.</h2><p className="auth-copy">Request a new password reset email, then open the latest link.</p><Button className="w-full mt-5" asChild><Link to="/auth">Back to sign in<ArrowRight /></Link></Button></> : <><span className="auth-leaf"><LockKeyhole size={28} /></span><h2>Choose a new password</h2><form className="auth-form" onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} required /><small>Use at least 8 characters.</small></label><Button size="lg" className="w-full" disabled={busy} type="submit">{busy ? 'Updating…' : 'Update my password'}<ArrowRight /></Button></form></>}</div></div></>;
}

export function SettingsPage() {
  const workspace = useWorkspace();
  const { user, signOut } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const deleteAccount = useServerFn(deleteAccountFn);
  const exportData = useServerFn(exportDataFn);
  const [exporting, setExporting] = useState<'everything' | 'transactions' | null>(null);
  async function download(kind: 'everything' | 'transactions') {
    if (exporting) return;
    setExporting(kind);
    try {
      if (kind === 'everything') {
        saveFile(exportFileName('everything'), JSON.stringify(await exportData(), null, 2), 'application/json');
      } else {
        saveFile(exportFileName('transactions'), transactionsCsv(workspace.transactions.map(t => ({ date: t.date, description: t.description, merchant: displayMerchantName(t.merchant, t.category), category: categoryLabels[t.category], amountCents: t.amount, currency: t.currency, excluded: t.excluded, sample: t.sample }))), 'text/csv;charset=utf-8');
      }
      toast.success('Your download has started. Keep the file somewhere private.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your data could not be downloaded. Please try again.');
    } finally { setExporting(null); }
  }
  async function removeAccount() {
    if (deleteText !== 'DELETE' || deleting) return;
    setDeleting(true);
    try {
      await deleteAccount({ data: { confirmation: 'DELETE' } });
      await signOut();
      toast.success('Your account and all saved savings records have been deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Your account could not be deleted.');
    } finally { setDeleting(false); }
  }
  return <><PageHeader eyebrow="YOUR SPACE. YOUR CHOICES." title="Privacy comes first." description="You should always know what’s saved, what isn’t, and how to remove it." /><section className="settings-section"><div className="settings-heading"><ShieldCheck size={25} /><h2>What happens to your statements</h2></div><p>Your raw CSV and PDF files are parsed in your browser. They are never uploaded or stored. Account and card numbers are masked locally. Pocketplan adds no ads or tracking cookies; Lovable, which hosts the site, keeps basic visit statistics and error reports.</p><div className="connection-notice"><LockKeyhole size={20} /><div><strong>{user ? `Signed in as ${user.email}` : 'You’re exploring sample mode.'}</strong><p>{user ? `${workspace.transactions.length} transactions, ${workspace.commitments.length} commitments, ${workspace.scorecards.length} saved scorecards, and ${workspace.profile ? 'your money profile summary (home area, habit summaries and the answers you gave — never statements)' : 'no money profile'} are private to your account. Clear workspace and Delete account remove the money profile too.` : 'Sign in to save your transactions, goal, merchant corrections, commitments, and scorecards after a refresh.'}</p>{user ? <Button variant="outline" className="mt-4" onClick={() => void signOut()}><LogOut />Sign out</Button> : <Button className="mt-4" asChild><Link to="/auth">Sign in or create an account<ArrowRight /></Link></Button>}</div></div></section><section className="settings-section" aria-label="What’s saved"><h2>What’s saved</h2><ul className="text-sm list-disc pl-5 space-y-1"><li>Your transactions, including each statement description line (with card and account numbers removed), and your goal, merchant corrections, commitments, scorecards and suggestion changes.</li><li>Your latest written quarterly report.</li><li>Your money profile, only when you save it: confirmed home area, possible second area, trips, habit summaries, the optional answers you gave (postal code kept to its first three characters) and a rounded device location only if you ticked it. {workspace.profile ? <Link to="/profile" className="text-primary underline">View or delete your money profile</Link> : 'You have no saved money profile.'}</li><li>Never saved: raw statements, full account or card numbers.</li></ul></section><section className="settings-section" aria-label="Download my data"><h2>Download my data</h2><p>{user ? 'Get a copy of everything saved to your account: transactions, goal, commitments, scorecards, corrections, savings reports and your money profile.' : 'Nothing is saved in sample mode, but you can download the transactions on screen.'}</p><div className="flex flex-wrap gap-3">{user && <Button variant="outline" disabled={exporting !== null || !workspace.ready} onClick={() => void download('everything')}><Download />{exporting === 'everything' ? 'Preparing your file…' : 'Everything (JSON)'}</Button>}<Button variant="outline" disabled={exporting !== null || !workspace.ready || !workspace.transactions.length} onClick={() => void download('transactions')}><Download />{exporting === 'transactions' ? 'Preparing your file…' : 'Transactions (CSV)'}</Button></div></section><section className="settings-section"><h2>Sample data</h2><p>{workspace.transactions.filter(t => t.sample).length} sample transactions in this workspace. Your uploaded records are kept separate.</p><div className="flex flex-wrap gap-3"><Button variant="outline" disabled={workspace.saving} onClick={() => void workspace.loadSamples()}>Load first three sample months<Plus /></Button><Button variant="outline" disabled={workspace.saving} onClick={() => void workspace.loadSamples(true)}>Load fourth sample month<Plus /></Button><Button variant="outline" disabled={workspace.saving} onClick={() => void workspace.clearSamples()}><Trash2 />Clear sample data</Button></div></section><section className="settings-section"><h2>{user ? 'Clear my saved workspace' : 'Clear this preview session'}</h2><p>Remove transactions, merchant corrections, your goal, commitments, and scorecards. {user ? 'This permanently removes your savings records, but does not delete your sign-in account.' : 'This only clears the temporary sample session.'}</p>{confirm ? <div className="flex flex-wrap gap-3"><Button variant="destructive" disabled={workspace.saving} onClick={() => { void workspace.clearAll(); setConfirm(false); }}><Trash2 />Yes, clear all my data</Button><Button variant="outline" onClick={() => setConfirm(false)}>Keep my data</Button></div> : <Button variant="outline" onClick={() => setConfirm(true)}><Trash2 />Clear all workspace data</Button>}</section>{user && <section className="settings-section"><h2>Delete my account</h2><p>Permanently delete your sign-in account and all uploads, goals, corrections, commitments, reviews and scorecards. This cannot be undone.</p>{deleteConfirm ? <div className="flex flex-col items-start gap-3"><label className="text-xs">Type DELETE to confirm<input aria-label="Account deletion confirmation" className="block mt-2" value={deleteText} onChange={event => setDeleteText(event.target.value)} disabled={deleting} /></label><div className="flex flex-wrap gap-3"><Button variant="destructive" disabled={deleteText !== 'DELETE' || deleting || workspace.saving || !workspace.ready} onClick={() => void removeAccount()}><Trash2 />{deleting ? 'Deleting account…' : 'Permanently delete my account'}</Button><Button variant="outline" disabled={deleting} onClick={() => { setDeleteConfirm(false); setDeleteText(''); }}>Keep my account</Button></div></div> : <Button variant="destructive" disabled={!workspace.ready || workspace.saving} onClick={() => setDeleteConfirm(true)}><Trash2 />Delete my account</Button>}</section>}<section className="settings-section"><h2>A note about the numbers</h2><p>Reports use CAD or USD separately, calendar-month averages, and your own history. Income is detected from positive deposits unless you enter a take-home override. Transfers between your own accounts and credit card payments don’t count as spending; e-Transfers to people, like rent, do. Savings estimates are projections, not guarantees.</p><p>Informational only. Not financial advice. No investment, tax, or debt-product recommendations.</p></section></>;
}
