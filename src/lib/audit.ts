import { db, type DbOrTx } from "@/db";
import { auditLog } from "@/db/schema";

export async function audit(
  actorId: string | null,
  action: string,
  target?: string,
  data?: Record<string, unknown>,
  ip?: string,
  tx: DbOrTx = db,
) {
  await tx.insert(auditLog).values({ actorId, action, target, data, ip });
}
