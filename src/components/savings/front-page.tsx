// What a new, signed-out visitor sees before adding anything: what Pocketplan does, how, and where their data goes.
import { Link } from '@tanstack/react-router';
import { LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const showFrontPage = ({ ready, isAuthenticated, count }: { ready: boolean; isAuthenticated: boolean; count: number }) =>
  ready && !isAuthenticated && count === 0;

/** A few real-looking statement lines, and the plain advice they turn into. Made up; no real account. */
const lines = [
  ['Sep 03', 'TIM HORTONS #2241 TORONTO ON', '−4.85'],
  ['Sep 09', 'TIM HORTONS #2241 TORONTO ON', '−5.10'],
  ['Sep 14', 'DOORDASH*QUEEN SHAWARMA', '−42.35'],
  ['Sep 18', 'TIM HORTONS #2241 TORONTO ON', '−4.85'],
] as const;

export function FrontPage({ onTrySample, busy }: { onTrySample: () => void; busy: boolean }) {
  return <div className="front-page">
    <section className="front-hero" aria-labelledby="front-title">
      <div className="front-copy">
        <h1 id="front-title">A savings plan from your bank statements.</h1>
        <p>Upload a CSV or PDF from online banking. Pocketplan shows where your money goes, suggests a few changes that fit your habits, and helps you check in each month. No bank login.</p>
        <div className="front-actions">
          <Button asChild size="lg"><Link to="/upload">Upload a statement</Link></Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={onTrySample}>Try with sample data</Button>
        </div>
        <p className="front-signin">Already have an account? <Link to="/auth">Sign in</Link></p>
      </div>
      <figure className="front-demo" aria-label="Example: statement lines turned into a suggestion">
        <div className="front-statement" aria-hidden="true">
          {lines.map(([date, text, amount], i) => <div key={i} className="front-line"><span>{date}</span><span>{text}</span><span>{amount}</span></div>)}
        </div>
        <figcaption className="front-advice">
          <strong>Tim Hortons, about 12 visits a month</strong>
          <span>Going 3 fewer times could keep about $15 a month, or $180 a year.</span>
        </figcaption>
      </figure>
    </section>

    <section className="front-steps" aria-labelledby="front-how">
      <h2 id="front-how">How it works</h2>
      <ol>
        <li><strong>Download a statement.</strong> Most Canadian banks offer a CSV in online banking. Three months works best.</li>
        <li><strong>See your plan.</strong> Spending by category and store, and your top ideas to save, ranked by how much they save for the effort.</li>
        <li><strong>Check in each month.</strong> Add the new statement to see what changed, how your commitments went and how close your goal is.</li>
      </ol>
    </section>

    <section className="front-privacy" aria-labelledby="front-private">
      <h2 id="front-private"><LockKeyhole size={16} aria-hidden="true" />Private by design</h2>
      <ul>
        <li>Your statement files are read on this device and never uploaded.</li>
        <li>No bank login, and no connection to your bank.</li>
        <li>If you create an account, only the transactions you add are saved, with card and account numbers removed.</li>
        <li>Your data is never sold or used for ads. Download or delete it any time.</li>
      </ul>
      <Link className="text-link" to="/privacy">Read the privacy policy</Link>
    </section>
  </div>;
}
