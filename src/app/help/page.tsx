import Link from "next/link";
import { Doc } from "@/components/doc/Doc";
import s from "@/components/doc/doc.module.css";
import { Support } from "@/components/doc/Support";

export const metadata = { title: "Help", description: "Answers to common questions about buying and selling accounts on Handover." };

const FAQ: [string, React.ReactNode][] = [
  [
    "How do I know the seller really owns the account?",
    <>Before a listing goes live the seller puts a code in the bio or channel description and a person checks it. Listings that passed show “Ownership checked”. You also check the account yourself in the deal room before the seller is paid.</>,
  ],
  [
    "Can the seller take the account back after the deal?",
    <>That is the main risk with any account sale. Change the email, phone number and password, turn on two-step login with your own app and log out other sessions, all inside the 72-hour check window. If the seller takes it back while the money is in escrow, open a dispute.</>,
  ],
  [
    "Why are emails and phone numbers hidden in chat?",
    <>Until a deal is paid, contact details are masked so nobody is pushed into paying outside escrow, which is how most account-sale scams happen. Once the buyer has paid, you can share whatever you need.</>,
  ],
  [
    "What happens if I don't confirm?",
    <>If the check window ends without a confirmation or a dispute, the payment is released to the seller. We send reminders before that happens.</>,
  ],
  [
    "How do YouTube transfers work?",
    <>YouTube channels on a brand account move through Google&apos;s manager-then-owner process. The seller adds you as a manager, and after Google&apos;s seven-day wait makes you the primary owner. The deal room walks both of you through it.</>,
  ],
  [
    "How do I get paid as a seller?",
    <>When the buyer confirms, the money arrives in your Handover wallet. Request a withdrawal to a bank account, UPI or PayPal from <Link href="/account/wallet">your wallet</Link>. We send payouts within two working days. If the buyer paid through Escrow.com, it pays your bank account directly and nothing goes through the wallet.</>,
  ],
  [
    "Can I sell an account I bought somewhere else?",
    <>Yes, if you control it now and can pass the ownership check. Mention it in the description; buyers prefer to know an account&apos;s history.</>,
  ],
  [
    "What can't be listed?",
    <>Accounts you don&apos;t control, accounts with bought or botted followers presented as real, hacked or stolen accounts, and accounts built around illegal content. We remove such listings and may close the seller&apos;s account.</>,
  ],
  [
    "I think a listing is a scam.",
    <>Use “Report this listing” at the bottom of the listing page. Never pay anyone outside Handover, whatever they tell you.</>,
  ],
];

export default function HelpPage() {
  return (
    <Doc kicker="Help" title="Questions people ask" intro={<>Can&apos;t find your answer? Read <Link href="/how-it-works">how escrow works</Link>, or reach us through <Support />.</>}>
      <div className={s.faq}>
        {FAQ.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <div>
              <p>{a}</p>
            </div>
          </details>
        ))}
      </div>
    </Doc>
  );
}
