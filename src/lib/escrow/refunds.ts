import { audit } from "@/lib/audit";
import { providerFor } from "@/lib/payments";
import type { ProviderName } from "@/lib/payments/types";

// The ledger already shows the money as returned; this moves it at the gateway. A failure
// is logged for an admin to retry by hand rather than undoing the order change.
export async function refundPayment(provider: ProviderName, providerRef: string, amountCents: number, orderId: string) {
  try {
    await providerFor(provider).refund(providerRef, amountCents);
    await audit(null, "refund.sent", orderId, { provider, providerRef, amountCents });
  } catch (err) {
    await audit(null, "refund.failed", orderId, { provider, providerRef, amountCents, error: String(err).slice(0, 300) });
  }
}
