// Overview card: the one thing to do next in the monthly routine.
import { Link } from '@tanstack/react-router';
import { ArrowRight, CalendarCheck, CheckCircle2, UploadCloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { nextStep, statementMonths } from '@/domain/monthly';
import { useWorkspace } from './workspace';

const monthName = (month: string) => new Date(`${month}-02T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
const dayName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

export function NextStepCard({ today = new Date() }: { today?: Date }) {
  const w = useWorkspace();
  const own = w.analysis.filter(t => !t.sample);
  // Sample data has no real months to follow up on.
  if (!own.length) return null;
  const step = nextStep(statementMonths(own, w.currency), w.scorecards.filter(s => (s.currency ?? 'USD') === w.currency).map(s => s.month), today);
  if (!step) return null;
  if (step.kind === 'check-in') return <section className="next-step-card" aria-label="Your next step">
    <CalendarCheck aria-hidden="true" /><div><h2>Check in on {monthName(step.month)}</h2><p>See how {monthName(step.month)} compared with your usual and confirm what you put aside. It takes a couple of minutes.</p></div>
    <Button asChild><Link to="/scorecard" search={{ month: step.month }}>Start check-in<ArrowRight /></Link></Button>
  </section>;
  if (step.kind === 'upload') return <section className="next-step-card" aria-label="Your next step">
    <UploadCloud aria-hidden="true" /><div><h2>Add your {monthName(step.month)} statement</h2><p>{monthName(step.month)} has ended, so your bank should have the statement ready. Add it to check in on the month.</p></div>
    <Button asChild><Link to="/upload">Upload statement<ArrowRight /></Link></Button>
  </section>;
  return <section className="next-step-card quiet" aria-label="Your next step">
    <CheckCircle2 aria-hidden="true" /><div><h2>You’re up to date</h2><p>Your {monthName(step.month)} statement should be ready after {dayName(step.from)}. Come back then to add it and check in.</p></div>
  </section>;
}
