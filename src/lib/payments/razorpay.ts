import { createHmac } from "node:crypto";
import Razorpay from "razorpay";
import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import type { PaymentProvider } from "./types";

let client: Razorpay | undefined;
const razorpay = () => (client ??= new Razorpay({ key_id: env().RAZORPAY_KEY_ID!, key_secret: env().RAZORPAY_KEY_SECRET! }));

const hmac = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");

// The signature Razorpay Checkout hands back to the browser after a payment.
export function checkoutSignatureValid(orderId: string, paymentId: string, signature: string) {
  return safeEqual(hmac(env().RAZORPAY_KEY_SECRET!, `${orderId}|${paymentId}`), signature);
}

export function webhookSignatureValid(rawBody: string, signature: string) {
  return safeEqual(hmac(env().RAZORPAY_WEBHOOK_SECRET!, rawBody), signature);
}

export async function fetchPayment(paymentId: string) {
  return razorpay().payments.fetch(paymentId);
}

export const razorpayProvider: PaymentProvider = {
  name: "razorpay",
  label: "UPI, cards, net banking",
  note: "For buyers in India. Processed by Razorpay.",

  async checkout(order) {
    const rp = await razorpay().orders.create({
      amount: order.buyerTotalCents,
      currency: "USD",
      receipt: order.publicId,
      notes: { orderId: order.id },
    });
    return { kind: "razorpay", keyId: env().RAZORPAY_KEY_ID!, orderId: rp.id, amount: order.buyerTotalCents, currency: "USD" };
  },

  async refund(providerRef, amountCents) {
    await razorpay().payments.refund(providerRef, { amount: amountCents });
  },
};
