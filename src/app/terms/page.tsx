import Link from "next/link";
import { Doc } from "@/components/doc/Doc";
import s from "@/components/doc/doc.module.css";

export const metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <Doc kicker="Legal" title="Terms of use" updated="17 December 2026" intro="These terms are the agreement between you and Handover when you use the site. They are written to be read; please do.">
      <section className={s.callout}>
        <h2>The platform risk</h2>
        <p>
          Instagram, TikTok and YouTube have their own rules about selling, buying or transferring accounts, and some of them forbid it. A platform may
          restrict, suspend or remove an account after it changes hands. Handover is not part of, or endorsed by, any of these platforms, and we cannot
          stop them acting on an account. You buy and sell at that risk.
        </p>
      </section>

      <section>
        <h2>1. What Handover does</h2>
        <p>
          Handover is a marketplace and escrow service. Sellers list accounts they control; buyers pay into escrow; we release the money to the seller when
          the buyer confirms the handover or the check window ends, or we decide a dispute. We are not the seller of any account and we do not own the
          accounts listed.
        </p>
        <p>The site also has a tool for making animated videos, which works without buying or selling anything.</p>
      </section>

      <section>
        <h2>2. Your account on Handover</h2>
        <ul>
          <li>You must be at least 18 and able to enter a binding contract.</li>
          <li>Give accurate details, keep your password safe, and tell us if you think someone else has used your account.</li>
          <li>One person, one account. We may close accounts used for fraud, abuse or to get around these terms.</li>
        </ul>
      </section>

      <section>
        <h2>3. Selling</h2>
        <ul>
          <li>You may only list an account you control and have the right to sell.</li>
          <li>Everything in the listing must be true, including the numbers and the screenshots. Do not list accounts whose audience was bought or botted unless you say so plainly.</li>
          <li>After payment you must start the handover within 48 hours and hand over full control.</li>
          <li>You must not take the account back, or try to, after the deal.</li>
        </ul>
      </section>

      <section>
        <h2>4. Buying</h2>
        <ul>
          <li>Check the account during the check window and confirm only when you have full control.</li>
          <li>If you do not confirm or open a dispute before the window ends, the payment is released to the seller.</li>
          <li>Numbers in a listing describe the account at the time of listing. We do not promise future reach or earnings.</li>
        </ul>
      </section>

      <section>
        <h2>5. Payments, fees and escrow</h2>
        <p>
          Fees are listed on the <Link href="/fees">fees page</Link> and shown before you pay. Payments are processed by Stripe or Razorpay; we do not
          see or store your card details. Money in escrow is held until the deal ends. Wallet balances can be withdrawn; we may hold a withdrawal while we
          look into suspected fraud.
        </p>
        <p>
          When a buyer chooses Escrow.com, that company holds the money and pays the seller, under its own terms. By listing an account or paying for
          one this way, you ask us to open the deal there for you, as its broker, at the price and fee shown on the order.
        </p>
      </section>

      <section>
        <h2>6. Dealing off the site</h2>
        <p>
          Do not take a deal that started on Handover outside it to avoid fees or escrow. We cannot help with payments made outside Handover, and we may
          close accounts that do this.
        </p>
      </section>

      <section>
        <h2>7. Disputes</h2>
        <p>
          When a dispute is opened we review the deal room, messages and order history and may ask both sides for more. We then refund, release or split
          the money. Our decision on the money in escrow is final as far as Handover is concerned; it does not take away any rights you have under the law.
        </p>
      </section>

      <section>
        <h2>8. Making videos</h2>
        <ul>
          <li>The videos you make are yours to post and earn from. The same idea can give someone else a similar video.</li>
          <li>A computer writes the scripts. They can be wrong, so check what matters before you post. What you publish is your responsibility.</li>
          <li>Do not make videos that are hateful, sexual, deceptive about real people, or against the law. We may delete such videos and close the account.</li>
          <li>There is a daily limit, and the studio is not always on. Keep your own copy of a finished video.</li>
        </ul>
      </section>

      <section>
        <h2>9. What we are not responsible for</h2>
        <p>
          To the extent the law allows, Handover is not liable for what a platform does to an account, for losses after a deal is completed, or for
          indirect losses. Our total liability for a deal is limited to the fees we earned on it.
        </p>
      </section>

      <section>
        <h2>10. Changes</h2>
        <p>We may change these terms. We will show the date of the last change at the top and email you about significant changes. Using Handover after a change means you accept it.</p>
      </section>
    </Doc>
  );
}
