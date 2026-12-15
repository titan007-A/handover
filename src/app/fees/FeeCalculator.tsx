"use client";

import { useState } from "react";
import { inputClass } from "@/components/ui";
import { dealAmounts, formatUsd, parseUsd, type FeePayer } from "@/lib/money";
import s from "./fees.module.css";

export function FeeCalculator() {
  const [price, setPrice] = useState("2500");
  const [payer, setPayer] = useState<FeePayer>("buyer");
  const cents = parseUsd(price);
  const deal = cents !== null && cents >= 1000 ? dealAmounts(cents, payer) : null;

  return (
    <section className={s.calc} aria-label="Fee calculator">
      <div className={s.inputs}>
        <label>
          <span className="kicker">Price (USD)</span>
          <input className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label>
          <span className="kicker">Fee paid by</span>
          <select className={inputClass} value={payer} onChange={(e) => setPayer(e.target.value as FeePayer)}>
            <option value="buyer">Buyer</option>
            <option value="split">Split</option>
            <option value="seller">Seller</option>
          </select>
        </label>
      </div>
      <dl className={s.out} aria-live="polite">
        <div>
          <dt>Escrow fee</dt>
          <dd>{deal ? formatUsd(deal.feeCents) : "—"}</dd>
        </div>
        <div>
          <dt>Buyer pays</dt>
          <dd>{deal ? formatUsd(deal.buyerTotalCents) : "—"}</dd>
        </div>
        <div>
          <dt>Seller gets</dt>
          <dd>{deal ? formatUsd(deal.sellerNetCents) : "—"}</dd>
        </div>
      </dl>
    </section>
  );
}
