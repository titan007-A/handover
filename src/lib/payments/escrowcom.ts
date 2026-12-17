import { z } from "zod";
import { env, isSandbox } from "@/lib/env";
import type { PaymentProvider } from "./types";

// Escrow.com holds the buyer's money and pays the seller; we are the broker on the deal and
// get our fee from it. https://www.escrow.com/api/docs
export const CHECK_DAYS = 3;

const host = () => (isSandbox() ? "escrow-sandbox.com" : "escrow.com");
const api = () => env().ESCROW_API_URL ?? `https://api.${host()}`;
const PAY = "/integration/pay/2018-03-31";
const TRANSACTION = "/2017-09-01/transaction";

export class EscrowComError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Escrow.com answered ${status}: ${detail}`);
  }
}

async function call(method: "GET" | "POST" | "PATCH", path: string, body?: unknown, asCustomer?: string): Promise<unknown> {
  const { ESCROW_EMAIL, ESCROW_API_KEY } = env();
  const file = body instanceof FormData;
  const res = await fetch(api() + path, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${ESCROW_EMAIL}:${ESCROW_API_KEY}`).toString("base64")}`,
      // for a form, fetch sets the type itself, with the boundary in it
      ...(!file && { "content-type": "application/json" }),
      ...(asCustomer && { "as-customer": asCustomer }),
    },
    body: file ? body : body ? JSON.stringify(body) : undefined,
    // opening a deal can take them well over ten seconds
    signal: AbortSignal.timeout(method === "GET" ? 10_000 : 25_000),
    cache: "no-store",
  }).catch((err: unknown) => {
    throw new EscrowComError(0, String(err));
  });
  const text = await res.text();
  if (!res.ok) throw new EscrowComError(res.status, text.slice(0, 300));
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new EscrowComError(res.status, "the answer was not JSON");
  }
}

const cents = z.coerce.number().transform((usd) => Math.round(usd * 100));
const flag = z.boolean().nullish();

const transactionSchema = z.object({
  id: z.number().int(),
  reference: z.string().nullish(),
  currency: z.string(),
  is_cancelled: flag,
  is_draft: flag,
  parties: z.array(
    z.object({
      role: z.string(),
      customer: z.string(),
      agreed: flag,
      next_step: z.string().nullish(),
      verification_required: flag,
      disbursement_method_selected: flag,
    }),
  ),
  items: z.array(
    z.object({
      type: z.string(),
      status: z
        .object({ shipped: flag, received: flag, accepted: flag, rejected: flag, accepted_returned: flag, canceled: flag, in_dispute: flag })
        .nullish(),
      schedule: z.array(
        z.object({
          amount: cents,
          payer_customer: z.string(),
          status: z.object({ secured: flag, payment_sent: flag, payment_received: flag, disbursed_to_beneficiary: flag, disbursed_to_payer: flag }).nullish(),
        }),
      ),
      fees: z.array(z.object({ amount: cents, payer_customer: z.string() })).nullish(),
    }),
  ),
});

type Side = { agreed: boolean; needsDetails: boolean; link: string; feeCents: number };

export type Deal = {
  reference: string | null;
  currency: string;
  buyerPaysCents: number;
  sellerGetsCents: number;
  buyer: Side;
  seller: Side;
  bankChosen: boolean;
  feeBankChosen: boolean;
  paymentSent: boolean;
  secured: boolean;
  shipped: boolean;
  received: boolean;
  accepted: boolean;
  rejected: boolean;
  arbitration: boolean;
  returned: boolean;
  draft: boolean;
  cancelled: boolean;
};

// next_step signs its reader in as that party, so each side may only ever see their own.
// The page without a token asks them to sign in.
const link = (ref: number, step: string | null | undefined) =>
  step && /^https:\/\/([\w-]+\.)*escrow(-sandbox)?\.com\//.test(step) ? step : `https://www.${host()}/transaction/${ref}`;

const REJECTED = /^buyer rejected/i;
const RETURNED = /^seller accepts the returned/i;
const RETURN_REFUSED = /^seller rejects the returned/i;

// After a rejection Escrow.com sends the deal without its items, so what happened next is only
// in the timeline, and the amounts are the ones we read before.
export function readDeal(json: unknown, notes: string[] = [], before: Deal | null = null): Deal {
  const tx = transactionSchema.parse(json);
  const party = (role: string) => tx.parties.find((p) => p.role === role);
  const buyer = party("buyer");
  const seller = party("seller");
  const broker = party("broker");
  const goods = tx.items.filter((i) => !i.type.endsWith("_fee"));
  const said = (what: RegExp) => notes.some((n) => what.test(n));
  const rejected = goods.length === 0 && said(REJECTED);
  if (!buyer || !seller || (goods.length === 0 && !rejected)) throw new Error(`Escrow.com transaction ${tx.id} has no buyer, seller or item`);

  // until the buyer pays, the deal is a draft that already says it is cancelled
  const draft = Boolean(tx.is_draft && tx.is_cancelled) && !rejected;
  const is = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const sum = (rows: { amount: number; payer_customer: string }[], payer: string) =>
    rows.reduce((n, r) => (is(r.payer_customer, payer) ? n + r.amount : n), 0);
  const lines = tx.items.flatMap((i) => i.schedule);
  const fees = tx.items.flatMap((i) => i.fees ?? []);
  const price = goods.flatMap((i) => i.schedule);
  const all = (key: keyof NonNullable<(typeof goods)[number]["status"]>) => goods.every((i) => i.status?.[key]);
  const paid = (key: keyof NonNullable<(typeof price)[number]["status"]>) => price.every((p) => p.status?.[key]);

  const side = (p: typeof buyer): Side => ({
    agreed: Boolean(p.agreed) && !draft,
    needsDetails: Boolean(p.verification_required),
    link: link(tx.id, p.next_step),
    feeCents: sum(fees, p.customer),
  });

  if (rejected) {
    return {
      reference: tx.reference ?? null,
      currency: tx.currency.toLowerCase(),
      buyerPaysCents: before?.buyerPaysCents ?? 0,
      sellerGetsCents: before?.sellerGetsCents ?? 0,
      buyer: { ...side(buyer), feeCents: before?.buyer.feeCents ?? 0 },
      seller: { ...side(seller), feeCents: before?.seller.feeCents ?? 0 },
      bankChosen: Boolean(seller.disbursement_method_selected),
      feeBankChosen: Boolean(broker?.disbursement_method_selected),
      paymentSent: true,
      secured: true,
      shipped: true,
      received: true,
      accepted: false,
      rejected: true,
      arbitration: said(RETURN_REFUSED),
      returned: said(RETURNED),
      draft: false,
      cancelled: Boolean(tx.is_cancelled),
    };
  }

  return {
    reference: tx.reference ?? null,
    currency: tx.currency.toLowerCase(),
    buyerPaysCents: sum(lines, buyer.customer),
    sellerGetsCents: price.reduce((n, p) => n + p.amount, 0) - sum(lines, seller.customer),
    buyer: side(buyer),
    seller: side(seller),
    bankChosen: Boolean(seller.disbursement_method_selected),
    feeBankChosen: Boolean(broker?.disbursement_method_selected),
    paymentSent: paid("payment_sent") || paid("payment_received"),
    secured: paid("secured"),
    shipped: all("shipped"),
    received: all("received"),
    accepted: all("accepted") || paid("disbursed_to_beneficiary"),
    rejected: all("rejected"),
    arbitration: all("in_dispute"),
    returned: all("accepted_returned") || paid("disbursed_to_payer"),
    draft,
    cancelled: !draft && (Boolean(tx.is_cancelled) || all("canceled")),
  };
}

const timelineSchema = z.array(z.object({ notes: z.string() }));

export async function fetchDeal(ref: string, before: Deal | null = null) {
  const path = `${TRANSACTION}/${encodeURIComponent(ref)}`;
  const json = await call("GET", path);
  const { items } = transactionSchema.parse(json);
  if (items.some((i) => !i.type.endsWith("_fee"))) return readDeal(json);
  const timeline = timelineSchema.parse(await call("GET", `${path}/timeline-entries`));
  return readDeal(json, timeline.map((t) => t.notes), before);
}

export async function cancelDeal(ref: string, reason: string) {
  try {
    await call("PATCH", `${TRANSACTION}/${encodeURIComponent(ref)}`, { action: "cancel", cancel_information: { cancellation_reason: reason } });
  } catch (err) {
    // cancelling twice is refused, and that is fine
    if (!(err instanceof EscrowComError) || !(await fetchDeal(ref)).cancelled) throw err;
  }
}

const banksSchema = z.object({
  available_disbursement_methods: z.array(z.object({ type: z.string(), total: cents })),
  saved_disbursement_methods: z.array(z.object({ id: z.number().int(), type: z.string(), currency: z.string(), is_default: flag })),
  selected_disbursement_method: z.unknown(),
});

// Escrow.com keeps our fee until we say which of our saved bank accounts it goes to, deal by
// deal. Answers false while the account has no bank that fits.
export async function chooseFeeBank(ref: string) {
  const path = `${TRANSACTION}/${encodeURIComponent(ref)}/disbursement_methods`;
  const banks = banksSchema.parse(await call("GET", path));
  if (banks.selected_disbursement_method) return true;
  const arrives = new Map(banks.available_disbursement_methods.map((m) => [m.type, m.total]));
  const [best] = banks.saved_disbursement_methods
    .filter((b) => b.currency.toLowerCase() === "usd" && arrives.has(b.type))
    .sort((a, b) => Number(b.is_default ?? false) - Number(a.is_default ?? false) || arrives.get(b.type)! - arrives.get(a.type)!);
  if (!best) return false;
  await call("POST", path, { id: best.id });
  return true;
}

const wantedSchema = z.object({
  additional_documents: z.array(z.object({ document_id: z.number().int(), document_type: z.string(), requested_from: z.string() })),
});

export type WantedDocument = { id: number; type: string; from: string };

// A document leaves this list once it is uploaded. One they turn down comes back with a new id.
export async function wantedDocuments(ref: string): Promise<WantedDocument[]> {
  const { additional_documents: docs } = wantedSchema.parse(await call("GET", `/v4/transaction/${encodeURIComponent(ref)}/additional_documents`));
  return docs.map((d) => ({ id: d.document_id, type: d.document_type, from: d.requested_from.toLowerCase() }));
}

export async function uploadDocument(ref: string, documentId: number, email: string, pdf: Uint8Array<ArrayBuffer>) {
  const form = new FormData();
  form.set("file", new Blob([pdf], { type: "application/pdf" }), "written-agreement.pdf");
  await call("POST", `/v4/transaction/${encodeURIComponent(ref)}/file/additional_document/${documentId}`, form, email);
}

// Only accounts Escrow.com has approved as partners may act for a buyer or seller. Everyone
// else gets a refusal here, and the person does the step themselves on escrow.com.
export async function actFor(ref: string, email: string, action: "ship" | "receive" | "accept" | "reject") {
  try {
    await call("PATCH", `${TRANSACTION}/${encodeURIComponent(ref)}`, { action }, email);
    return true;
  } catch (err) {
    if (err instanceof EscrowComError) return false;
    throw err;
  }
}

const landingSchema = z.object({ landing_page: z.string().url(), transaction_id: z.number().int() });

async function openCheckout(reference: string) {
  try {
    return landingSchema.safeParse(await call("GET", `${PAY}?reference=${encodeURIComponent(reference)}`)).data ?? null;
  } catch (err) {
    if (err instanceof EscrowComError && err.status >= 400 && err.status < 500) return null;
    throw err;
  }
}

export const escrowcomProvider: PaymentProvider = {
  name: "escrowcom",
  label: "Escrow.com",
  note: "A licensed escrow company holds the money until you accept the account. Bank transfer, card or PayPal, depending on the deal. Its own fee is shown before you pay, and it may ask for an ID.",

  async checkout(order, { title, url, buyerEmail, sellerEmail }) {
    const open = await openCheckout(order.publicId);
    if (open) return { kind: "redirect", url: open.landing_page, ref: String(open.transaction_id) };

    const buyerFee = order.buyerTotalCents - order.priceCents;
    const sellerFee = order.priceCents - order.sellerNetCents;
    // whoever pays our fee pays Escrow.com's as well
    const payers = [buyerFee > 0 && buyerEmail, sellerFee > 0 && sellerEmail].filter((p) => p !== false);
    const fees = payers.map((payer_customer) => ({ type: "escrow", payer_customer, split: 1 / payers.length }));
    // Escrow.com hides an email only from a side that pays no fee, and only one way, so on a
    // split fee both sides see each other's address there.
    const blind = sellerFee === 0 ? sellerEmail : buyerFee === 0 ? buyerEmail : null;
    const hidden = blind ? { visibility: { hidden_from: [blind] } } : {};
    const brokerFee = (amountCents: number, payer: string) => ({
      type: "broker_fee",
      schedule: [{ amount: amountCents / 100, payer_customer: payer, beneficiary_customer: "me" }],
      fees,
      ...hidden,
    });

    const base = env().APP_URL;
    const created = landingSchema.parse(
      await call("POST", PAY, {
        currency: "usd",
        description: `Handover order ${order.publicId}: ${title}`.slice(0, 256),
        reference: order.publicId,
        return_url: `${base}/orders/${order.publicId}?paid=1`,
        redirect_type: "automatic",
        parties: [
          { role: "broker", customer: "me", agreed: true, initiator: true },
          { role: "buyer", customer: buyerEmail, agreed: true, lock_email: true, ...(blind === sellerEmail && hidden) },
          { role: "seller", customer: sellerEmail, agreed: true, ...(blind === buyerEmail && hidden) },
        ],
        items: [
          {
            type: "general_merchandise",
            category: "social_media_accounts",
            shipping_type: "no_shipping",
            title: title.slice(0, 200),
            description: `Login and full control of the account listed at ${url}`.slice(0, 500),
            quantity: 1,
            inspection_period: CHECK_DAYS * 86_400,
            schedule: [{ amount: order.priceCents / 100, payer_customer: buyerEmail, beneficiary_customer: sellerEmail }],
            fees,
          },
          ...(buyerFee > 0 ? [brokerFee(buyerFee, buyerEmail)] : []),
          ...(sellerFee > 0 ? [brokerFee(sellerFee, sellerEmail)] : []),
        ],
      }),
    );
    return { kind: "redirect", url: created.landing_page, ref: String(created.transaction_id) };
  },

  async refund(providerRef) {
    await cancelDeal(providerRef, "The order was closed before the payment arrived.");
  },
};
