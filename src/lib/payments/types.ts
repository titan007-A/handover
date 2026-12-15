import type { Order } from "@/lib/escrow/orders";

export type ProviderName = "stripe" | "razorpay" | "sandbox";

export type Checkout =
  | { kind: "redirect"; url: string }
  | { kind: "razorpay"; keyId: string; orderId: string; amount: number; currency: string };

export interface PaymentProvider {
  name: ProviderName;
  label: string;
  note: string;
  checkout(order: Order, listingTitle: string): Promise<Checkout>;
  refund(providerRef: string, amountCents: number): Promise<void>;
}
