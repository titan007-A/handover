import { Doc } from "@/components/doc/Doc";
import s from "@/components/doc/doc.module.css";
import { Support } from "@/components/doc/Support";

export const metadata = { title: "Privacy" };

const DATA: [string, string, string][] = [
  ["Email, username, password hash", "To run your account and sign you in", "Until you close your account"],
  ["Listings, offers, messages", "To run the marketplace and settle disputes", "Until you close your account, longer if part of a disputed deal"],
  ["Video ideas, scripts and videos", "To make your videos and show them to you", "Until you delete the video; finished files for a shorter time"],
  ["Login details put in a deal room", "So the buyer can take the account over", "Encrypted, deleted 7 days after the deal closes"],
  ["Payout details", "To send you your money", "Encrypted, kept with the payout record"],
  ["IP address and device", "To keep accounts secure and stop fraud", "Sessions end after 30 days; security logs kept 12 months"],
  ["Payment records", "Accounting and refunds", "As long as tax law requires"],
];

export default function PrivacyPage() {
  return (
    <Doc kicker="Legal" title="Privacy" updated="17 December 2026" intro="What we keep, why, and for how long. We don't sell personal data and we don't run ad trackers.">
      <section className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>What</th>
              <th>Why</th>
              <th>How long</th>
            </tr>
          </thead>
          <tbody>
            {DATA.map(([what, why, how]) => (
              <tr key={what}>
                <td>{what}</td>
                <td>{why}</td>
                <td>{how}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Who else sees it</h2>
        <ul>
          <li>Stripe and Razorpay process payments. Card numbers go to them, never to us.</li>
          <li>If a deal is paid through Escrow.com, we send it both sides&apos; email addresses and what is being sold for how much. It asks each of you for the ID and bank details it needs.</li>
          <li>Videos are made on our own computer. While writing a script it looks the subject up on the web, so do not put private things in an idea.</li>
          <li>Our hosting and database providers store the site&apos;s data.</li>
          <li>Our email provider sends account and order emails.</li>
          <li>The other side of a deal sees your username, your messages and what you share in the deal room.</li>
        </ul>
      </section>

      <section>
        <h2>How we protect it</h2>
        <p>
          Passwords are stored as Argon2id hashes. Login details shared in a deal and payout details are encrypted with AES-256-GCM, and each opening of a
          deal&apos;s login details is logged. Sign-in sessions use secure, HTTP-only cookies, and you can turn on two-step login in settings.
        </p>
      </section>

      <section>
        <h2>Your rights</h2>
        <p>
          You can see and correct your details in your account settings. To get a copy of your data or close your account, contact us through <Support />. We keep what we must for open deals, disputes and the law, and delete the rest.
        </p>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>We use one cookie to keep you signed in, a short-lived one while you set up two-step login, and one that remembers you have seen the opening animation until you close the browser. No advertising or analytics cookies.</p>
      </section>
    </Doc>
  );
}
