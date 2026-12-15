import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { payouts } from "@/db/schema";
import { seal } from "@/lib/crypto";
import { notify } from "@/lib/notify";
import { formatUsd } from "@/lib/money";
import { post, walletBalance } from "./ledger";

export const MIN_PAYOUT_CENTS = 2000;
export type Method = "bank" | "upi" | "paypal";

export class PayoutError extends Error {}

const hint = (destination: string) => {
  const clean = destination.replace(/\s+/g, "");
  return clean.length <= 4 ? "••••" : `••••${clean.slice(-4)}`;
};

export async function requestPayout(userId: string, amountCents: number, method: Method, destination: string) {
  if (!Number.isSafeInteger(amountCents) || amountCents < MIN_PAYOUT_CENTS) {
    throw new PayoutError(`The smallest payout is ${formatUsd(MIN_PAYOUT_CENTS)}.`);
  }
  return db.transaction(async (tx) => {
    // one payout request at a time per user, so two at once can't spend the same balance
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`wallet:${userId}`}))`);
    const balance = await walletBalance(userId, tx);
    if (amountCents > balance) throw new PayoutError(`You can withdraw up to ${formatUsd(balance)}.`);

    const [payout] = await tx
      .insert(payouts)
      .values({ userId, amountCents, method, destination: seal(destination, `payout:${userId}`), destinationHint: hint(destination) })
      .returning();
    await post(tx, "payout requested", [
      { account: "wallet", userId, amountCents: -amountCents },
      { account: "payouts", amountCents },
    ], { payoutId: payout!.id });
    return payout!;
  });
}

export async function decidePayout(payoutId: string, adminId: string, decision: "paid" | "rejected", reference: string) {
  const payout = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).for("update");
    if (!row || row.status !== "requested") throw new PayoutError("This payout was already handled.");
    if (decision === "paid") {
      await post(tx, "payout sent", [
        { account: "payouts", amountCents: -row.amountCents },
        { account: "gateway", amountCents: row.amountCents },
      ], { payoutId });
    } else {
      await post(tx, "payout rejected", [
        { account: "payouts", amountCents: -row.amountCents },
        { account: "wallet", userId: row.userId, amountCents: row.amountCents },
      ], { payoutId });
    }
    await tx
      .update(payouts)
      .set({ status: decision, reference: reference || null, decidedBy: adminId, decidedAt: new Date() })
      .where(eq(payouts.id, payoutId));
    return row;
  });
  await notify(payout.userId, {
    title: decision === "paid" ? `Payout sent: ${formatUsd(payout.amountCents)}` : "Payout returned to your wallet",
    body: decision === "paid" ? `Reference: ${reference}` : reference,
    href: "/account/wallet",
    email: true,
  });
}
