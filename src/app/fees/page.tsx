import { Doc } from "@/components/doc/Doc";
import s from "@/components/doc/doc.module.css";
import { escrowFee, FEE_HIGH_RATE, FEE_LOW_RATE, FEE_MIN_CENTS, FEE_TIER_CENTS, formatUsd } from "@/lib/money";
import { FeeCalculator } from "./FeeCalculator";

export const metadata = {
  title: "Fees",
  description: "Handover charges one escrow fee: 7% of the first $2,000 and 4% above that, at least $10. No listing or withdrawal fees.",
};

const pct = (r: number) => `${(r * 100).toFixed(0)}%`;

export default function FeesPage() {
  return (
    <Doc
      kicker="Fees"
      title="One fee, paid when a deal closes"
      intro={`${pct(FEE_LOW_RATE)} of the first ${formatUsd(FEE_TIER_CENTS)} and ${pct(FEE_HIGH_RATE)} of the rest, at least ${formatUsd(FEE_MIN_CENTS)}. Listing, offers and messages are free.`}
    >
      <FeeCalculator />

      <section className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Price</th>
              <th>Fee</th>
              <th>Effective rate</th>
            </tr>
          </thead>
          <tbody>
            {[10_000, 50_000, 100_000, 200_000, 500_000, 1_000_000, 5_000_000].map((p) => (
              <tr key={p}>
                <td className="mono">{formatUsd(p)}</td>
                <td className="mono">{formatUsd(escrowFee(p))}</td>
                <td className="mono">{((escrowFee(p) / p) * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Who pays</h2>
        <p>The buyer pays the fee on top of the price unless the seller chooses to pay it or split it. The listing shows which, and the checkout shows the exact amount before you pay.</p>
      </section>

      <section>
        <h2>Deals through Escrow.com</h2>
        <p>Escrow.com charges its own fee on top of ours, paid by the same side. It is shown on its checkout before anyone pays, and its own rules decide whether it comes back with a refund. It may ask the buyer and the seller for an ID before the payment clears.</p>
      </section>

      <section>
        <h2>Refunds</h2>
        <p>If an order is cancelled or a dispute ends in a full refund, the buyer gets back everything they paid, fee included. When a dispute is split, no fee is kept.</p>
      </section>

      <section>
        <h2>Withdrawals</h2>
        <p>Moving money from your wallet to a bank account, UPI or PayPal is free on our side. Your bank may charge for receiving international transfers.</p>
      </section>
    </Doc>
  );
}
