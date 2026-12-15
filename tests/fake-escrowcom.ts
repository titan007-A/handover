// Stands in for the Escrow.com API. The answers copy what the real sandbox sends, including
// the fresh deal that says it is cancelled while it is still a draft.
type Json = Record<string, unknown>;
type Item = { type: string; status?: Record<string, boolean>; schedule: { amount: number | string; payer_customer: string; status: Record<string, boolean> }[]; fees?: Json[] };
type Transaction = { id: number; reference: string; currency: string; is_cancelled: boolean | null; is_draft?: boolean; parties: Json[]; items: Item[] };

export const BROKER = "broker@handover.test";

export class FakeEscrowCom {
  deals = new Map<string, Transaction>();
  calls: string[] = [];
  down = false;
  approved = false;
  refuseCancel = false;
  private next = 5_600_000;

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Json) : {};
    const as = new Headers(init?.headers).get("as-customer");
    this.calls.push(`${method} ${url.pathname}${body.action ? ` ${String(body.action)}` : ""}${as ? ` as ${as}` : ""}`);
    if (this.down) return Response.json({ error: "An unhandled error occurred." }, { status: 500 });

    if (url.pathname.startsWith("/integration/pay/")) {
      if (method === "POST") return this.landing(this.create(body), 201);
      const found = [...this.deals.values()].find((d) => d.reference === url.searchParams.get("reference"));
      return found ? this.landing(found) : Response.json({ error: "Transaction with this reference cannot be found" }, { status: 404 });
    }

    const deal = this.deals.get(url.pathname.split("/").pop()!);
    if (!deal) return Response.json({ error: "Not found" }, { status: 404 });
    if (method === "GET") return Response.json(deal);
    if (as && !this.approved) return Response.json({ error: "Partner account not authorized to perform actions on behalf of customers" }, { status: 403 });
    if (body.action === "cancel") {
      if (this.refuseCancel || (deal.is_cancelled && !deal.is_draft)) return Response.json({ error: "This transaction can't be cancelled" }, { status: 400 });
      delete deal.is_draft;
      deal.is_cancelled = true;
      this.item(deal).status!.canceled = true;
    } else {
      this.item(deal).status![body.action === "ship" ? "shipped" : "rejected"] = true;
    }
    return Response.json(deal);
  };

  private landing(deal: Transaction, status = 200) {
    return Response.json({ landing_page: `https://www.escrow-sandbox.com/pay?token=${deal.id}`, token: String(deal.id), transaction_id: deal.id }, { status });
  }

  private item = (deal: Transaction) => deal.items[0]!;

  private create(body: Json) {
    const id = this.next++;
    const me = (who: unknown) => (who === "me" ? BROKER : String(who));
    const deal: Transaction = {
      id,
      reference: String(body.reference),
      currency: String(body.currency),
      is_cancelled: true,
      is_draft: true,
      parties: (body.parties as Json[]).map((p) => ({ ...p, customer: me(p.customer), verification_required: true, disbursement_method_selected: p.role === "seller" ? false : undefined })),
      items: (body.items as Item[]).map((i) => ({
        ...i,
        fees: i.type.endsWith("_fee") ? [] : (i.fees ?? []).map((f) => ({ ...f, amount: (50 * Number(f.split)).toFixed(2) })),
        status: i.type.endsWith("_fee") ? undefined : { shipped: false, received: false, accepted: false, rejected: false, canceled: false },
        schedule: i.schedule.map((s) => ({ ...s, amount: Number(s.amount).toFixed(2), status: { secured: false } })),
      })),
    };
    this.deals.set(String(id), deal);
    return deal;
  }

  // the buyer said the payment is on its way; the real API keeps calling this a draft
  send(ref: string) {
    const deal = this.deals.get(ref)!;
    deal.is_cancelled = null;
    for (const s of this.item(deal).schedule) s.status = { payment_sent: true };
  }

  // what a deal looks like when it is cancelled after that
  revert(ref: string) {
    Object.assign(this.deals.get(ref)!, { is_cancelled: true, is_draft: true });
    for (const s of this.item(this.deals.get(ref)!).schedule) s.status = {};
  }

  open(ref: string) {
    const deal = this.deals.get(ref)!;
    delete deal.is_draft;
    deal.is_cancelled = null;
    for (const p of deal.parties) if (p.role === "seller") Object.assign(p, { disbursement_method_selected: true, verification_required: false });
    for (const p of deal.parties) p.next_step = `https://www.escrow-sandbox.com/agree?tid=${ref}&token=${String(p.role)}`;
  }

  pay(ref: string) {
    this.open(ref);
    for (const s of this.item(this.deals.get(ref)!).schedule) s.status = { payment_sent: true, payment_received: true, secured: true };
  }

  set(ref: string, status: Record<string, boolean>) {
    Object.assign(this.item(this.deals.get(ref)!).status!, status);
  }

  reprice(ref: string, amount: string) {
    this.item(this.deals.get(ref)!).schedule[0]!.amount = amount;
  }
}
