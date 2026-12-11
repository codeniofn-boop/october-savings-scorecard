import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { PageHeader } from './shell';
import { contactEmail, policyUpdated } from '@/lib/site';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="report-section legal-section"><h2>{title}</h2><div className="legal-body">{children}</div></section>;
}

const Contact = () => <a className="text-primary underline underline-offset-2" href={`mailto:${contactEmail}`}>{contactEmail}</a>;

export function PrivacyPage() {
  return <>
    <PageHeader eyebrow={`LAST UPDATED ${policyUpdated.toUpperCase()}`} title="Privacy policy" description="What Pocketplan keeps, where it goes, and how to delete it, in plain English." />
    <Section title="The short version">
      <ul>
        <li>Your bank statements are read <strong>on your device</strong>. The files themselves are never uploaded.</li>
        <li>If you create an account, the transactions you add are saved to your private account, with card and account numbers removed.</li>
        <li>Nothing goes to an AI service unless you click <strong>Write my savings report</strong> and approve exactly what is sent.</li>
        <li>We don't sell your data, show ads or add tracking cookies.</li>
        <li>You can delete everything at any time from <Link to="/settings" className="text-primary underline underline-offset-2">Settings</Link>.</li>
      </ul>
    </Section>
    <Section title="What we store, and where">
      <p>Without an account, your transactions stay in your browser and are gone when you refresh or close the page.</p>
      <p>With an account, these are stored in a database run by <strong>Supabase</strong>. Each record is tied to your account, and the database only lets you read or change your own records:</p>
      <ul>
        <li>Your email address and a securely hashed password.</li>
        <li>Transactions you add: date, amount, currency, category, a cleaned-up store name and the description line from your statement. Card and account numbers are removed before saving.</li>
        <li>Your savings goal, category corrections, the changes you commit to, monthly check-ins (including the amount you say you put aside) and suggestions you dismiss.</li>
        <li>Your latest written savings report.</li>
        <li>Your money profile, only if you save it: your home area, habit summaries, the optional answers you gave (postal code kept to its first three characters) and, only if you tick it, a location rounded to about 1 km.</li>
      </ul>
      <p>We never store your statement files or full card or account numbers.</p>
    </Section>
    <Section title="The optional AI report">
      <p>When you click <strong>Write my savings report</strong>, you first see a review window listing exactly what will be sent: totals by category and store, the ranked suggestions and any profile details you tick. Only after you approve it is that summary sent to an <strong>OpenAI</strong> model through <strong>Lovable’s AI gateway</strong> to write the report.</p>
      <p>Individual transactions, statement description lines, account numbers, your email, postal code and exact location are never sent. Store names are cleaned up first. Only your biggest stores and the ones your suggestions mention are included. The names of people you send e-Transfers to are never sent, and clinics, pharmacies and places of worship appear only as “Private merchant”.</p>
    </Section>
    <Section title="Maps and nearby places">
      <p>If you search for nearby places, the city or postal code you type is sent to <strong>OpenStreetMap</strong> (its Nominatim and Overpass services) to find shops near you. If you use <strong>Use my current location</strong>, your browser asks your permission first, and only a location rounded to about 1 km is sent to OpenStreetMap to name your area.</p>
    </Section>
    <Section title="Cookies and browser storage">
      <p>When you're signed in, your browser keeps a sign-in token so you stay signed in. Pocketplan adds no advertising or tracking cookies. Your financial data is not kept in browser storage. If you choose columns for a bank file, the column names you picked are remembered in this browser so your next file from that bank is ready; no rows or amounts are kept.</p>
    </Section>
    <Section title="Getting a copy or deleting your data">
      <ul>
        <li><strong>Download my data</strong> in Settings gives you a copy of everything saved to your account (JSON), or your transactions as a spreadsheet (CSV).</li>
        <li><strong>Clear my saved workspace</strong> in Settings removes your transactions, goal, corrections, commitments, scorecards, reports and money profile, and keeps your account.</li>
        <li><strong>Delete my account</strong> in Settings removes all of the above and your account itself. This can't be undone.</li>
        <li>Your money profile can also be deleted on its own from the <Link to="/profile" className="text-primary underline underline-offset-2">Your money profile</Link> page.</li>
      </ul>
      <p>Saved data stays in your account until you clear it or delete your account. We don't delete it on our own schedule.</p>
    </Section>
    <Section title="Where the app runs">
      <p>Pocketplan is built and hosted with <strong>Lovable</strong>. Account data is stored by Supabase. When you ask for a written report, the summary you approve is processed by OpenAI through Lovable’s AI gateway. Lovable also keeps basic visit statistics and technical error reports for the site; Pocketplan doesn’t send it your statements or transactions. These providers process data to run the service.</p>
    </Section>
    <Section title="Questions">
      <p>Write to <Contact />. If we change this policy, we'll update the date at the top of this page.</p>
    </Section>
  </>;
}

export function TermsPage() {
  return <>
    <PageHeader eyebrow={`LAST UPDATED ${policyUpdated.toUpperCase()}`} title="Terms of use" description="The simple rules for using Pocketplan." />
    <Section title="What Pocketplan is">
      <p>Pocketplan is a free tool that reads your bank statements and suggests ways you might spend less. It is <strong>informational only</strong> and is <strong>not financial, tax, legal or investment advice</strong>. Decide what's right for you, and talk to a qualified professional for advice about your situation.</p>
    </Section>
    <Section title="Estimates are estimates">
      <ul>
        <li>Savings marked <strong>Exact</strong> come from the amounts in your own statements. Anything else is an estimate, not a quote or guarantee.</li>
        <li>Prices, store details and opening hours from maps can be out of date. Always check current prices before switching.</li>
        <li>Reports written by AI are checked against your numbers but can still contain mistakes.</li>
      </ul>
    </Section>
    <Section title="Your account">
      <ul>
        <li>Keep your password private. You're responsible for activity on your account.</li>
        <li>Only upload statements that belong to you or that you're allowed to use.</li>
        <li>Don't try to access other people's data, overload the service, or use it for anything unlawful.</li>
        <li>You can delete your account at any time from Settings. We may suspend accounts that break these terms.</li>
      </ul>
    </Section>
    <Section title="The service">
      <p>We work to keep Pocketplan available and accurate, but it is provided “as is”, without warranties. We may change or stop features. To the extent the law allows, we aren't liable for decisions you make based on the app or for indirect losses.</p>
    </Section>
    <Section title="Which laws apply">
      <p>These terms are governed by the laws of Canada and of the province or territory where you live. Nothing in them takes away rights you have under consumer protection law.</p>
    </Section>
    <Section title="Privacy">
      <p>How we handle your data is explained in the <Link to="/privacy" className="text-primary underline underline-offset-2">Privacy policy</Link>.</p>
    </Section>
    <Section title="Contact">
      <p>Questions about these terms: <Contact />. If we change them, we'll update the date at the top of this page.</p>
    </Section>
  </>;
}

const faqs: Array<[string, ReactNode]> = [
  ['How do I get started?', <>Click <strong>Upload statements</strong> and choose a CSV, OFX/QFX or PDF download from your bank, or click <strong>Try with sample data</strong> to look around first. Three months of statements give the best report.</>],
  ['Which files work?', <>CSV exports from most Canadian and US banks work best, including Tangerine, Simplii, EQ Bank, National Bank and French-language downloads. A Quicken (QFX) or Money (OFX) download works too, and is often the most exact. PDF statements from RBC, TD, Scotiabank, BMO and CIBC, for bank accounts and credit cards, in English or French, should work too, as long as they're the PDF your bank gives you (not a scan or a photo). Always check the preview before adding: if dates or amounts look wrong, use a CSV export from your online banking instead.</>],
  ['Why do bill payments show just the company name?', <>Lines like “PRE-AUTHORIZED DEBIT ROGERS” and “Bill payment - ROGERS” are the same bill, so they’re grouped as <strong>Rogers</strong>. The full statement line is shown under the name on Transactions. Payments to your own credit card are left out of spending, because the purchases are already on the card statement.</>],
  ['Are my statements uploaded?', <>No. They're read on your device. If you're signed in, only the transactions you add are saved, with card and account numbers removed.</>],
  ['Why do I need an account?', <>You don't, to try it. Without an account, everything disappears when you refresh. An account keeps your plan, goal and progress.</>],
  ['A purchase is in the wrong category', <>Open <Link to="/transactions" className="text-primary underline underline-offset-2">Transactions</Link> and change its category. Your report updates straight away.</>],
  ['What does “Exact” or “Estimate” mean?', <><strong>Exact</strong> savings use the amounts in your statements. <strong>Estimate</strong> is a typical range for switching stores or plans; check current prices before you switch.</>],
  ['What is the AI report?', <>An optional, friendlier write-up of your plan. You see exactly what will be sent before anything goes to the AI, and every sentence is checked against your numbers. If AI isn't available, you get the built-in report instead.</>],
  ['How do I remove the sample data?', <>Go to <Link to="/settings" className="text-primary underline underline-offset-2">Settings</Link> and click <strong>Clear sample data</strong>. Your own uploads stay.</>],
  ['Are e-Transfers counted?', <>Yes. e-Transfers and other payments to people (rent, splitting a bill) count as spending under “e-Transfers and personal payments”, without the person's name. e-Transfers you receive in the same month (someone paying you back) are taken off that spending first; anything received beyond what you sent counts as income. Your Transactions list always shows the real amounts. Transfers between your own accounts and credit card payments are left out. e-Transfers that mention rent go to Housing automatically. If your e-Transfers are mostly rent, change the category on <Link to="/transactions" className="text-primary underline underline-offset-2">Transactions</Link>; this changes all of them together.</>],
  ['How do I get a copy of my data?', <>In <Link to="/settings" className="text-primary underline underline-offset-2">Settings</Link>, under <strong>Download my data</strong>, choose <strong>Everything (JSON)</strong> or <strong>Transactions (CSV)</strong>.</>],
  ['How do I delete my data or account?', <>In <Link to="/settings" className="text-primary underline underline-offset-2">Settings</Link>: <strong>Clear my saved workspace</strong> removes your data, and <strong>Delete my account</strong> removes everything including the account.</>],
  ['I forgot my password', <>On the <Link to="/auth" className="text-primary underline underline-offset-2">sign-in page</Link>, click <strong>Forgot your password?</strong> and follow the link in the email.</>],
];

export function HelpPage() {
  return <>
    <PageHeader eyebrow="HELP" title="How can we help?" description="Quick answers about using Pocketplan." />
    <section className="report-section legal-section"><div className="faq-list">{faqs.map(([q, a]) => <details key={q} className="faq-item"><summary>{q}</summary><p>{a}</p></details>)}</div></section>
    <Section title="Still stuck?">
      <p>Write to <Contact /> and tell us what you were doing and what you saw. Please don't send statements or account numbers by email.</p>
      <p>See also the <Link to="/privacy" className="text-primary underline underline-offset-2">Privacy policy</Link> and <Link to="/terms" className="text-primary underline underline-offset-2">Terms of use</Link>.</p>
    </Section>
  </>;
}
