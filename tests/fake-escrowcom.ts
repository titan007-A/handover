// Stands in for the Escrow.com API. The answers copy what the real sandbox sends, including
// the fresh deal that says it is cancelled while it is still a draft.
type Json = Record<string, unknown>;
type Item = { type: string; status?: Record<string, boolean>; schedule: { amount: number | string; payer_customer: string; status: Record<string, boolean> }[]; fees?: Json[] };
type Transaction = { id: number; reference: string; currency: string; is_cancelled: boolean | null; is_draft?: boolean; parties: Json[]; items: Item[] };

export const BROKER = "broker@handover.test";

export class FakeEscrowCom {
  deals = new Map<string, Transaction>();
  notes = new Map<string, string[]>();
  calls: string[] = [];
  down = false;
  approved = false;
  refuseCancel = false;
  // the bank accounts saved in our own account there
  banks: Json[] = [];
  // open document requests, and the files that arrived for them
  wanted = new Map<string, { document_id: number; document_type: string; requested_from: string }[]>();
  uploads: { document: number; as: string | null; type: string; size: number }[] = [];
  refuseUploads = false;
  private next = 5_600_000;
  private nextDocument = 1595;

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const file = init?.body instanceof FormData ? (init.body.get("file") as File) : null;
    const body = init?.body && !file ? (JSON.parse(String(init.body)) as Json) : {};
    const as = new Headers(init?.headers).get("as-customer");
    this.calls.push(`${method} ${url.pathname}${body.action ? ` ${String(body.action)}` : ""}${as ? ` as ${as}` : ""}`);
    if (this.down) return Response.json({ error: "An unhandled error occurred." }, { status: 500 });

    if (url.pathname.startsWith("/integration/pay/")) {
      if (method === "POST") return this.landing(this.create(body), 201);
      const found = [...this.deals.values()].find((d) => d.reference === url.searchParams.get("reference"));
      return found ? this.landing(found) : Response.json({ error: "Transaction with this reference cannot be found" }, { status: 404 });
    }

    const [, , , id, part] = url.pathname.split("/");
    const deal = this.deals.get(id!);
    if (!deal) return Response.json({ error: "Not found" }, { status: 404 });
    if (part === "additional_documents") return Response.json({ additional_documents: this.wanted.get(id!) ?? [] });
    if (part === "file" && file) {
      const document = Number(url.pathname.split("/").at(-1));
      const open = this.wanted.get(id!) ?? [];
      const slot = open.find((d) => d.document_id === document);
      const owner = deal.parties.find((p) => p.role === slot?.requested_from)?.customer;
      if (this.refuseUploads || !slot || as !== owner) return Response.json({ error: "Document request not found" }, { status: 404 });
      this.uploads.push({ document, as, type: file.type, size: file.size });
      this.wanted.set(id!, open.filter((d) => d !== slot));
      return new Response(null, { status: 200 });
    }
    if (part === "disbursement_methods") {
      const broker = deal.parties.find((p) => p.role === "broker")!;
      if (method === "POST") {
        if (broker.bank) return Response.json({ error: "Broker disbursement method already set for this transaction." }, { status: 400 });
        Object.assign(broker, { bank: body.id, disbursement_method_selected: true });
      }
      return Response.json({
        available_disbursement_methods: [
          { total: "84.50", type: "wire_transfer" },
          { total: "94.50", type: "ach" },
        ],
        saved_disbursement_methods: this.banks,
        selected_disbursement_method: broker.bank ? { id: broker.bank } : null,
      });
    }
    if (part === "timeline-entries") return Response.json((this.notes.get(id!) ?? []).map((notes) => ({ notes, date_added: new Date() })));
    if (method === "GET") return Response.json(deal);
    if (as && !this.approved) return Response.json({ error: "Partner account not authorized to perform actions on behalf of customers" }, { status: 403 });
    if (body.action === "cancel") {
      if (this.refuseCancel || (deal.is_cancelled && !deal.is_draft)) return Response.json({ error: "This transaction can't be cancelled" }, { status: 400 });
      if (deal.is_cancelled) {
        delete deal.is_draft;
        this.item(deal).status!.canceled = true;
      } else {
        this.revert(id!);
      }
      deal.is_cancelled = true;
    } else if (body.action === "ship") {
      this.item(deal).status!.shipped = true;
    } else if (body.action === "receive" || body.action === "accept") {
      this.item(deal).status![`${body.action === "receive" ? "receive" : "accepte"}d`] = true;
    } else {
      this.reject(id!);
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
      parties: (body.parties as Json[]).map((p) => ({ ...p, customer: me(p.customer), verification_required: true, disbursement_method_selected: p.role === "buyer" ? undefined : false })),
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
    const deal = this.deals.get(ref)!;
    Object.assign(deal, { is_cancelled: true, is_draft: true });
    for (const s of deal.items[0]?.schedule ?? []) s.status = { payment_received: Boolean(s.status.payment_received) };
  }

  // from here on the real API leaves the items out, and only the timeline tells the rest
  reject(ref: string) {
    this.deals.get(ref)!.items = [];
    this.notes.set(ref, ["Buyer received the general merchandise. Inspection period starts", "Buyer rejected the general merchandise."]);
  }

  note(ref: string, text: string) {
    this.notes.get(ref)!.push(text);
  }

  open(ref: string) {
    const deal = this.deals.get(ref)!;
    deal.is_cancelled = null;
    for (const p of deal.parties) p.verification_required = undefined;
    deal.parties.find((p) => p.role === "seller")!.disbursement_method_selected = true;
    for (const p of deal.parties) p.next_step = `https://www.escrow-sandbox.com/agree?tid=${ref}&token=${String(p.role)}`;
  }

  pay(ref: string) {
    this.open(ref);
    for (const s of this.item(this.deals.get(ref)!).schedule) s.status = { payment_sent: true, payment_received: true, secured: true };
  }

  ask(ref: string, ...from: string[]) {
    const open = this.wanted.get(ref) ?? [];
    for (const requested_from of from) open.push({ document_id: this.nextDocument++, document_type: "Party's Written Agreement", requested_from });
    this.wanted.set(ref, open);
  }

  set(ref: string, status: Record<string, boolean>) {
    Object.assign(this.item(this.deals.get(ref)!).status!, status);
  }

  reprice(ref: string, amount: string) {
    this.item(this.deals.get(ref)!).schedule[0]!.amount = amount;
  }
}
