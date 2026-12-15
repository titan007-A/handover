import Link from "next/link";
import { Doc } from "@/components/doc/Doc";
import s from "@/components/doc/doc.module.css";
import { INSPECTION_H, PAYMENT_WINDOW_H, SELLER_WINDOW_H } from "@/lib/escrow/orders";
import { HANDOVER } from "@/lib/listings/handover";

export const metadata = {
  title: "How escrow works",
  description: "How buying and selling a creator account works on Handover: ownership checks, escrow, the sealed handover and disputes.",
};

export default function HowItWorks() {
  return (
    <Doc
      kicker="How it works"
      title="The money waits until the account is yours"
      intro="Handover sits between buyer and seller. The buyer's payment is held in escrow while the account changes hands, and the seller is paid only when the buyer confirms."
    >
      <section>
        <h2>Before a listing goes live</h2>
        <p>
          Sellers add a short code, like <code>HND-7Q2M-4K</code>, to the account&apos;s bio or channel description. A person on our team
          checks the code is there and that the analytics screenshots match the numbers in the listing. For YouTube we also check the code through
          YouTube&apos;s own API. Only then does the listing appear in search.
        </p>
        <p>The handle is hidden by default, so a listing can&apos;t be used to go around the marketplace.</p>
      </section>

      <section>
        <h2>Buying</h2>
        <ol>
          <li>Buy at the listed price, or make an offer. Offers last 48 hours and can be countered.</li>
          <li>Pay into escrow within {PAYMENT_WINDOW_H} hours: card, Apple Pay and Google Pay through Stripe, or UPI and net banking through Razorpay.</li>
          <li>The seller has {SELLER_WINDOW_H} hours to start the handover. If they don&apos;t, you can cancel and get the full amount back.</li>
          <li>Follow the checklist in the deal room. You have {INSPECTION_H} hours to check the account after the seller marks the handover done.</li>
          <li>Confirm, and the seller is paid. If you do nothing, the payment is released when the {INSPECTION_H} hours run out, so open a dispute in time if something is wrong.</li>
        </ol>
      </section>

      <section>
        <h2>Selling</h2>
        <ol>
          <li>List the account, add the code to the bio, upload screenshots and submit it for review.</li>
          <li>When a buyer pays, you get an email. Put the login details in the sealed box in the deal room. Only the buyer can open it, and every opening is logged.</li>
          <li>Once the buyer confirms, the money goes to your Handover wallet. Withdraw it to a bank account, UPI or PayPal. For deals paid through Escrow.com, the buyer accepts there and Escrow.com pays your bank.</li>
        </ol>
      </section>

      <section>
        <h2>The handover, platform by platform</h2>
        <h3>Instagram</h3>
        <ul>{HANDOVER.instagram.map((step) => <li key={step.key}>{step.text}</li>)}</ul>
        <h3>TikTok</h3>
        <ul>{HANDOVER.tiktok.map((step) => <li key={step.key}>{step.text}</li>)}</ul>
        <h3>YouTube</h3>
        <ul>{HANDOVER.youtube.map((step) => <li key={step.key}>{step.text}</li>)}</ul>
      </section>

      <section>
        <h2>Disputes</h2>
        <p>
          Either side can open a dispute while the money is in escrow. The money stays where it is while our team reads the deal room, the messages and the
          order history. We then refund the buyer, pay the seller, or split the amount, and explain the decision to both of you.
        </p>
        <div className={s.callout}>
          Keep everything on Handover. Contact details in chat are hidden until the deal is paid, and we can only help with deals that went through escrow.
        </div>
      </section>

      <section>
        <h2>What we don&apos;t do</h2>
        <p>
          We check that the seller controls the account and that the numbers match their analytics. We can&apos;t promise future reach, earnings or how a
          platform will treat an account after it changes hands. Buying and selling accounts may break a platform&apos;s terms; read{" "}
          <Link href="/terms">our terms</Link> before you buy.
        </p>
      </section>
    </Doc>
  );
}
