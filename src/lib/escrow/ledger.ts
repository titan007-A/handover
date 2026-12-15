import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, type DbOrTx } from "@/db";
import { ledger, LEDGER_ACCOUNTS } from "@/db/schema";

type Account = (typeof LEDGER_ACCOUNTS)[number];
export type Entry = { account: Account; amountCents: number; userId?: string };

// Double entry: the lines of one transaction always sum to zero.
export async function post(tx: DbOrTx, memo: string, entries: Entry[], refs: { orderId?: string; payoutId?: string } = {}) {
  const sum = entries.reduce((n, e) => n + e.amountCents, 0);
  if (sum !== 0) throw new Error(`Unbalanced ledger transaction "${memo}": ${sum}`);
  if (entries.some((e) => !Number.isSafeInteger(e.amountCents))) throw new Error("Ledger amounts must be whole cents");
  const txId = randomUUID();
  await tx.insert(ledger).values(
    entries
      .filter((e) => e.amountCents !== 0)
      .map((e) => ({ txId, memo, account: e.account, userId: e.userId ?? null, amountCents: e.amountCents, ...refs })),
  );
  return txId;
}

export async function walletBalance(userId: string, tx: DbOrTx = db) {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${ledger.amountCents}), 0)` })
    .from(ledger)
    .where(and(eq(ledger.account, "wallet"), eq(ledger.userId, userId)));
  return Number(row?.total ?? 0);
}

export async function accountBalance(account: Account, tx: DbOrTx = db) {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${ledger.amountCents}), 0)` })
    .from(ledger)
    .where(eq(ledger.account, account));
  return Number(row?.total ?? 0);
}
