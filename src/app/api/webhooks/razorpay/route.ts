import { eq } from "drizzle-orm";
import { db } from "@/db";
import { payments, webhookEvents } from "@/db/schema";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import { EscrowError, markPaid } from "@/lib/escrow/orders";
import { refundPayment } from "@/lib/escrow/refunds";
import { webhookSignatureValid } from "@/lib/payments/razorpay";

type Event = {
  event: string;
  payload: { payment?: { entity: { id: string; order_id: string; amount: number; currency: string; status: string } } };
};

export async function POST(request: Request) {
  const signature = request.headers.get("x-razorpay-signature");
  const eventId = request.headers.get("x-razorpay-event-id");
  if (!env().RAZORPAY_WEBHOOK_SECRET || !signature || !eventId) return new Response("Not configured", { status: 400 });

  const body = await request.text();
  if (!webhookSignatureValid(body, signature)) return new Response("Bad signature", { status: 400 });

  const fresh = await db.insert(webhookEvents).values({ id: `razorpay:${eventId}` }).onConflictDoNothing().returning();
  if (fresh.length === 0) return new Response("Already handled");

  const event = JSON.parse(body) as Event;
  const payment = event.payload.payment?.entity;
  if (event.event !== "payment.captured" || !payment || payment.currency !== "USD") return new Response("Ignored");

  // the Razorpay order was created by us at checkout, which ties it to our order
  const [created] = await db.select().from(payments).where(eq(payments.providerRef, payment.order_id));
  if (!created) return new Response("Unknown order");

  try {
    const result = await markPaid(created.orderId, "razorpay", payment.id, payment.amount);
    if (result.refund) await refundPayment("razorpay", payment.id, payment.amount, created.orderId);
  } catch (err) {
    if (!(err instanceof EscrowError)) {
      await db.delete(webhookEvents).where(eq(webhookEvents.id, `razorpay:${eventId}`));
      throw err;
    }
    await audit(null, "payment.rejected", created.orderId, { provider: "razorpay", reason: err.message });
  }
  return new Response("OK");
}
