import type { Order } from "@/lib/escrow/orders";

export type ProviderName = "stripe" | "razorpay" | "escrowcom" | "sandbox";

export type Checkout =
  | { kind: "redirect"; url: string; ref?: string }
  | { kind: "razorpay"; keyId: string; orderId: string; amount: number; currency: string };

export type Sale = { title: string; url: string; buyerEmail: string; sellerEmail: string };

export interface PaymentProvider {
  name: ProviderName;
  label: string;
  note: string;
  checkout(order: Order, sale: Sale): Promise<Checkout>;
  refund(providerRef: string, amountCents: number): Promise<void>;
}
