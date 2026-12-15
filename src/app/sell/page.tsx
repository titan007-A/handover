import Link from "next/link";
import { LinkButton, Notice, Panel } from "@/components/ui";
import { currentUser } from "@/lib/auth/session";
import { FEE_HIGH_RATE, FEE_LOW_RATE, FEE_MIN_CENTS, FEE_TIER_CENTS, formatUsd } from "@/lib/money";
import { StartForm } from "./StartForm";
import s from "./sell.module.css";

export const metadata = {
  title: "Sell your Instagram, YouTube or TikTok account",
  description: "List for free. Prove ownership with a code, get offers, and get paid through escrow.",
};

export default async function SellPage() {
  const user = await currentUser();
  return (
    <>
      <section className={`jewel ${s.hero}`} data-glow>
        <div className="wrap">
          <p className="kicker">For sellers · listing is free</p>
          <h1>Sell the account. Get paid once it&apos;s handed over.</h1>
          <p>
            Buyers pay into escrow before you give anything away. You hand the account over inside a deal room with a
            checklist for your platform, and the money lands in your wallet when the buyer confirms.
          </p>
          <ol className={s.steps}>
            <li><span><b>Prove it&apos;s yours</b>Put a short code in your bio.</span></li>
            <li><span><b>Describe it</b>Numbers, niche, price, screenshots.</span></li>
            <li><span><b>Get reviewed</b>We check the listing, usually same day.</span></li>
            <li><span><b>Sell safely</b>The buyer pays first. You hand over, then get paid.</span></li>
          </ol>
        </div>
      </section>

      <div className={`wrap ${s.layout}`}>
        <div className={s.start}>
          <Panel title="Start a listing">
            {!user ? (
              <div className={s.fieldset}>
                <p>You need an account to sell. It takes a minute.</p>
                <LinkButton href="/signup" variant="primary" block>Create an account</LinkButton>
                <LinkButton href="/login?next=/sell" block>Sign in</LinkButton>
              </div>
            ) : !user.emailVerified ? (
              <Notice tone="info">
                Confirm your email first. <Link href="/account">Send the link again</Link>
              </Notice>
            ) : (
              <StartForm />
            )}
          </Panel>
        </div>
        <aside className={s.side}>
          <Panel title="What it costs">
            <div className={s.fieldset}>
              <p>Listing is free. When the account sells, an escrow fee is taken:</p>
              <div className={s.fee}>
                <span>First {formatUsd(FEE_TIER_CENTS)}</span><b>{Math.round(FEE_LOW_RATE * 100)}%</b>
                <span>Above that</span><b>{Math.round(FEE_HIGH_RATE * 100)}%</b>
                <span>Minimum</span><b>{formatUsd(FEE_MIN_CENTS)}</b>
              </div>
              <p className="muted">The buyer pays it unless you choose to cover it or split it. <Link href="/fees">See examples</Link></p>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
