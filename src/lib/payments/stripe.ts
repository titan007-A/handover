import Stripe from "stripe";
import { env } from "@/lib/env";
import type { PaymentProvider } from "./types";

let client: Stripe | undefined;
export const stripe = () => (client ??= new Stripe(env().STRIPE_SECRET_KEY!));

export const stripeProvider: PaymentProvider = {
  name: "stripe",
  label: "Card",
  note: "Visa, Mastercard, Amex, Apple Pay and Google Pay, processed by Stripe.",

  async checkout(order, { title }) {
    const base = env().APP_URL;
    const session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: order.id,
        metadata: { orderId: order.id },
        payment_intent_data: { metadata: { orderId: order.id } },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: order.buyerTotalCents,
              product_data: { name: `Escrow payment: ${title}`.slice(0, 120) },
            },
          },
        ],
        // the order stops waiting for payment at this time, so the session should too
        expires_at: Math.max(Math.floor(order.paymentDueAt.getTime() / 1000), Math.floor(Date.now() / 1000) + 31 * 60),
        success_url: `${base}/orders/${order.publicId}?paid=1`,
        cancel_url: `${base}/orders/${order.publicId}`,
      },
      { idempotencyKey: `checkout-${order.id}-${order.buyerTotalCents}` },
    );
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { kind: "redirect", url: session.url };
  },

  async refund(providerRef, amountCents) {
    await stripe().refunds.create({ payment_intent: providerRef, amount: amountCents }, { idempotencyKey: `refund-${providerRef}-${amountCents}` });
  },
};
