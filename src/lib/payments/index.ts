import { env, isSandbox } from "@/lib/env";
import { razorpayProvider } from "./razorpay";
import { stripeProvider } from "./stripe";
import type { PaymentProvider, ProviderName } from "./types";

const sandboxProvider: PaymentProvider = {
  name: "sandbox",
  label: "Test payment",
  note: "Simulated checkout. No card is charged.",
  async checkout(order) {
    return { kind: "redirect", url: `/pay/test/${order.publicId}` };
  },
  async refund() {},
};

export function providers(): PaymentProvider[] {
  if (isSandbox()) return [sandboxProvider];
  const e = env();
  const list: PaymentProvider[] = [];
  if (e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET) list.push(stripeProvider);
  if (e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET && e.RAZORPAY_WEBHOOK_SECRET) list.push(razorpayProvider);
  return list;
}

export function provider(name: string): PaymentProvider | null {
  return providers().find((p) => p.name === (name as ProviderName)) ?? null;
}

export function providerFor(name: ProviderName): PaymentProvider {
  return { stripe: stripeProvider, razorpay: razorpayProvider, sandbox: sandboxProvider }[name];
}
