import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db";
import { webhookEvents } from "@/db/schema";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import { EscrowError, markPaid } from "@/lib/escrow/orders";
import { refundPayment } from "@/lib/escrow/refunds";
import { stripe } from "@/lib/payments/stripe";

export async function POST(request: Request) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return new Response("Not configured", { status: 400 });

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, signature, secret);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }

  const fresh = await db.insert(webhookEvents).values({ id: `stripe:${event.id}` }).onConflictDoNothing().returning();
  if (fresh.length === 0) return new Response("Already handled");

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    const orderId = session.metadata?.orderId;
    const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (session.payment_status !== "paid" || !orderId || !intent || session.currency !== "usd") return new Response("Ignored");
    try {
      const result = await markPaid(orderId, "stripe", intent, session.amount_total ?? 0);
      if (result.refund) await refundPayment("stripe", intent, session.amount_total ?? 0, orderId);
    } catch (err) {
      if (!(err instanceof EscrowError)) {
        // let Stripe retry: forget that we saw it
        await db.delete(webhookEvents).where(eq(webhookEvents.id, `stripe:${event.id}`));
        throw err;
      }
      await audit(null, "payment.rejected", orderId, { provider: "stripe", reason: err.message });
    }
  }
  return new Response("OK");
}
