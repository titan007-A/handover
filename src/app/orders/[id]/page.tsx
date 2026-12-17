import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { db } from "@/db";
import { disputes, listings, orderEvents, orders, reviews, users, vault } from "@/db/schema";
import { Thread } from "@/components/chat/Thread";
import { Badge, Notice, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { conversationFor } from "@/lib/deals/chat";
import { agreementFor, isAgreement, termsOf } from "@/lib/escrow/agreement";
import { heldPayment, refreshDeal } from "@/lib/escrow/held";
import { ACTIVE, heldElsewhere, INSPECTION_H } from "@/lib/escrow/orders";
import { maybeSweep } from "@/lib/escrow/sweeper";
import { HANDOVER } from "@/lib/listings/handover";
import { maskHandle } from "@/lib/listings/platforms";
import { formatUsd } from "@/lib/money";
import { providers } from "@/lib/payments";
import { cancel, confirmAccount, handedOver, tickStep } from "./actions";
import { Agreement } from "./Agreement";
import { HeldDeal } from "./HeldDeal";
import { ActionButton, DisputeForm, HandoverForm, PayButtons, ReviewForm, SealedBox } from "./parts";
import s from "./order.module.css";

export const metadata = { title: "Order", robots: { index: false } };

const STATUS: Record<string, string> = {
  awaiting_payment: "Waiting for payment",
  funded: "Paid into escrow",
  transferring: "Handover in progress",
  inspecting: "Buyer is checking",
  disputed: "In dispute",
  completed: "Complete",
  refunded: "Refunded",
  cancelled: "Cancelled",
};

const EVENT_TEXT: Record<string, string> = {
  created: "Order created",
  checkout_opened: "Buyer opened the Escrow.com checkout",
  funded: "Payment held in escrow",
  handover_started: "Seller started the handover",
  credentials_updated: "Seller updated the login details",
  credentials_viewed: "Buyer opened the login details",
  handed_over: "Seller marked the handover done",
  confirmed: "Buyer confirmed; seller paid",
  held_details: "Escrow.com asked for more details",
  held_received: "Buyer marked the account as received",
  held_released: "Buyer accepted; Escrow.com pays the seller",
  held_refunded: "Escrow.com is refunding the buyer",
  auto_released: "Inspection time ran out; seller paid",
  cancelled: "Cancelled before payment",
  cancelled_seller_late: "Cancelled: seller late; buyer refunded",
  payment_expired: "Not paid in time; cancelled",
  dispute_opened: "Dispute opened",
  dispute_refund: "Dispute decided: refund",
  dispute_release: "Dispute decided: seller paid",
  dispute_split: "Dispute decided: split",
  late_payment_refunded: "Late payment returned",
  agreement_signed: "Sale agreement signed",
  agreement_sent: "Agreement handed in at Escrow.com",
  agreement_rejected: "Escrow.com asked for a new agreement",
};

// reminders are for one person; the history is read by both
const QUIET = /^agreement_asked/;

const when = (d: Date | null) => (d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

function hoursLeft(d: Date | null) {
  if (!d) return "";
  const h = Math.max(0, Math.round((d.getTime() - Date.now()) / 3_600_000));
  return h >= 48 ? `${Math.round(h / 24)} days` : `${h} hours`;
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; error?: string }> }) {
  const { id } = await params;
  const { paid, error } = await searchParams;
  const user = await requireUser(`/orders/${id}`);
  after(maybeSweep);

  let [order] = await db.select().from(orders).where(eq(orders.publicId, id));
  if (!order || (order.buyerId !== user.id && order.sellerId !== user.id)) notFound();

  const held = heldElsewhere(order);
  const payment = held ? await heldPayment(order.id) : null;
  let deal = payment?.deal ?? null;
  if (payment && ACTIVE.includes(order.status)) {
    // coming back from Escrow.com, or never looked: wait for the answer. Otherwise look afterwards.
    if (paid || !deal) {
      deal = await refreshDeal(payment, deal ? 5 : 0);
      [order] = await db.select().from(orders).where(eq(orders.id, order.id));
      if (!order) notFound();
    } else {
      after(() => refreshDeal(payment, 60));
    }
  }
  const [listing] = await db.select().from(listings).where(eq(listings.id, order.listingId));
  const [buyer] = await db.select({ username: users.username }).from(users).where(eq(users.id, order.buyerId));
  const [seller] = await db.select({ username: users.username }).from(users).where(eq(users.id, order.sellerId));
  const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(asc(orderEvents.createdAt));
  const [sealed] = await db.select({ at: vault.updatedAt }).from(vault).where(eq(vault.orderId, order.id));
  const [openDispute] = await db.select().from(disputes).where(eq(disputes.orderId, order.id));
  const [myReview] = await db.select().from(reviews).where(and(eq(reviews.orderId, order.id), eq(reviews.authorId, user.id)));
  const convo = await conversationFor(order.listingId, order.buyerId);
  if (!listing) notFound();

  const isBuyer = user.id === order.buyerId;
  const agreement = held ? await agreementFor(order.id) : null;
  const asks = (agreement?.wanted ?? []).filter((w) => w.from === (isBuyer ? "buyer" : "seller") && !isAgreement(w.type)).map((w) => w.type);
  let terms = held ? (agreement?.terms ?? (await termsOf(order))) : null;
  // the buyer sees which account it is once the payment is in
  if (terms && isBuyer && !order.fundedAt && !listing.showHandle) terms = { ...terms, account: maskHandle(listing.handle) };
  const other = isBuyer ? seller!.username : buyer!.username;
  const steps = HANDOVER[listing.platform];
  const st = order.status;
  const youtube = listing.platform === "youtube";
  const sellerLate = st === "funded" && order.sellerDueAt && order.sellerDueAt < new Date();

  // which step the deal is on: 0 ordered, 1 paying, 2 handover, 3 checking, 5 all done
  const stage =
    st === "completed" ? 5 : st === "awaiting_payment" ? 1 : st === "inspecting" || (st === "disputed" && order.inspectionEndsAt) ? 3 : 2;
  const track = [
    { label: "Ordered", at: order.createdAt },
    { label: "Paid", at: order.fundedAt },
    { label: "Handover", at: order.transferStartedAt },
    { label: "Checking", at: order.inspectionEndsAt && new Date(order.inspectionEndsAt.getTime() - INSPECTION_H * 3_600_000) },
    { label: "Complete", at: st === "completed" ? order.closedAt : null },
  ];
  const buyerFee = order.buyerTotalCents - order.priceCents;
  const feeName = held ? "Handover fee" : "Escrow fee";
  const feeBy = buyerFee === 0 ? "seller pays" : buyerFee === order.feeCents ? "buyer pays" : "split";

  return (
    <div className="wrap">
      <div className={s.head}>
        <span className="kicker">Order {order.publicId} · {isBuyer ? "you are buying" : "you are selling"}</span>
        <h1>
          <Link href={`/listing/${listing.publicId}`}>{listing.title}</Link>
        </h1>
        <div>
          <Badge tone={st === "completed" ? "money" : st === "disputed" || st === "refunded" || st === "cancelled" ? "danger" : "brand"}>{STATUS[st]}</Badge>
        </div>
      </div>

      <div className={s.layout}>
        <div className={s.col}>
          {paid && st === "funded" && <Notice tone="ok">Payment received. It stays in escrow until you {held ? "accept" : "confirm"} the account.</Notice>}
          {paid && st === "awaiting_payment" && (
            <Notice tone="info">
              {held
                ? "Escrow.com has not confirmed the payment yet. A bank transfer can take a few days; we tell you both when it arrives."
                : "We are waiting for the payment provider to confirm. This page updates by itself."}
            </Notice>
          )}
          {error && <Notice tone="err">{error}</Notice>}

          {!["cancelled", "refunded"].includes(st) && (
            <ol className={s.track}>
              {track.map((t, i) => (
                <li key={t.label} data-state={i < stage ? "done" : i === stage ? "now" : "todo"}>
                  {t.label}
                  {t.at && <small>{when(t.at)}</small>}
                </li>
              ))}
            </ol>
          )}

          {held && ACTIVE.includes(st) && <HeldDeal id={order.publicId} deal={deal} isBuyer={isBuyer} status={st} asks={asks} />}
          {terms && (ACTIVE.includes(st) || (agreement?.buyerSignature && agreement.sellerSignature)) && (
            <Agreement id={order.publicId} row={agreement} terms={terms} isBuyer={isBuyer} canDownload={Boolean(order.fundedAt)} />
          )}

          {st === "awaiting_payment" && (
            <Panel title={isBuyer ? "Pay into escrow" : "Waiting for the buyer"}>
              <div className={s.stack}>
                <div className={s.money}>
                  <span>Price</span><b>{formatUsd(order.priceCents)}</b>
                  <span>{feeName}{buyerFee === 0 ? " (seller pays)" : ""}</span><b>{formatUsd(buyerFee)}</b>
                  <span className={s.total}>Total</span><b className={s.total}>{formatUsd(order.buyerTotalCents)}</b>
                </div>
                <p className="muted">
                  {isBuyer ? "Pay" : "The buyer has to pay"} within {hoursLeft(order.paymentDueAt)}, or the order is cancelled and the listing goes back on the market.
                </p>
                {isBuyer && !(held && deal?.paymentSent) && (
                  <PayButtons
                    id={order.publicId}
                    methods={providers().filter((p) => !held || p.name === "escrowcom").map(({ name, label, note }) => ({ name, label, note }))}
                  />
                )}
                <ActionButton action={cancel.bind(null, order.publicId)} label="Cancel the order" confirm="Cancel this order?" />
              </div>
            </Panel>
          )}

          {st === "funded" && !isBuyer && (
            <Panel title="Start the handover">
              <div className={s.stack}>
                <p>
                  {formatUsd(order.buyerTotalCents)} is held in escrow. Start within {hoursLeft(order.sellerDueAt)}.
                  {youtube ? " Add the buyer as a Manager of the channel, then press start." : " Put the login details in the sealed box below."}
                </p>
                <HandoverForm id={order.publicId} youtube={youtube} />
              </div>
            </Panel>
          )}

          {st === "funded" && isBuyer && (
            <Panel title="Waiting for the seller">
              <div className={s.stack}>
                <p>Your payment is safe {held ? "with Escrow.com" : "in escrow"}. The seller has {hoursLeft(order.sellerDueAt)} to start the handover.</p>
                {sellerLate && <ActionButton action={cancel.bind(null, order.publicId)} label="Cancel and get a refund" confirm="The seller missed the deadline. Cancel and refund?" variant="danger" />}
              </div>
            </Panel>
          )}

          {(st === "transferring" || st === "inspecting") && (
            <Panel title={isBuyer ? "Take over the account" : "Handover"}>
              <div className={s.stack}>
                {isBuyer && sealed && <SealedBox id={order.publicId} />}
                {!isBuyer && !youtube && <HandoverForm id={order.publicId} youtube={false} update />}
                <ul className={s.checklist}>
                  {steps.map((step) => {
                    const mine = (step.who === "buyer") === isBuyer;
                    // the seller's first step is the handover itself
                    const on = Boolean(order.checklist[step.key]) || (step === steps[0] && Boolean(order.transferStartedAt));
                    const body = (
                      <>
                        <span className={s.box} data-on={on}>{on ? "✓" : ""}</span>
                        <span>
                          <span className={s.who}>{step.who}</span>
                          {step.text}
                        </span>
                      </>
                    );
                    return (
                      <li key={step.key}>
                        {mine ? (
                          <form action={tickStep.bind(null, order.publicId, step.key)}>
                            <button type="submit" aria-pressed={on}>{body}</button>
                          </form>
                        ) : (
                          <div className={s.row}>{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {st === "inspecting" && !held && (
                  <p className="muted">
                    {isBuyer ? `Confirm within ${hoursLeft(order.inspectionEndsAt)}.` : `The buyer has ${hoursLeft(order.inspectionEndsAt)} to check and confirm.`} After that the payment is released automatically.
                  </p>
                )}
                {isBuyer ? (
                  (!held || st === "inspecting") && (
                    <ActionButton action={confirmAccount.bind(null, order.publicId)} label="I have the account: release the payment" confirm="Release the payment to the seller? This can't be undone." variant="primary" />
                  )
                ) : (
                  st === "transferring" && <ActionButton action={handedOver.bind(null, order.publicId)} label="I've handed it over" variant="primary" />
                )}
                <DisputeForm id={order.publicId} buyer={isBuyer} />
              </div>
            </Panel>
          )}

          {st === "funded" && <DisputeForm id={order.publicId} buyer={isBuyer} />}

          {st === "disputed" && openDispute && (
            <Panel title="Dispute">
              <div className={s.stack}>
                <p><b>{openDispute.reason}</b></p>
                <p className="muted">{openDispute.details}</p>
                {openDispute.status === "resolved" && <Notice tone="info">Our decision: {openDispute.decisionNote}</Notice>}
                {held && deal?.received && !deal.rejected ? (
                  <Notice tone="err">
                    {isBuyer ? "Reject the account on Escrow.com as well." : "The buyer still has to reject the account on Escrow.com."} Without that, Escrow.com pays the seller when the check period ends.
                  </Notice>
                ) : (
                  <Notice tone="info">The money stays in escrow while our team reviews the deal room, the messages and the order history. Add anything useful in the messages.</Notice>
                )}
              </div>
            </Panel>
          )}

          {st === "completed" && (
            <Panel title="Done">
              <div className={s.stack}>
                <p>{isBuyer ? `The account is yours. ${held ? "Escrow.com is paying the seller." : "The seller has been paid."}` : held ? "The buyer accepted. Escrow.com sends the money to the bank account you chose there." : `${formatUsd(order.sellerNetCents)} was added to your wallet.`}</p>
                {openDispute?.decisionNote && <Notice tone="info">Dispute decision: {openDispute.decisionNote}</Notice>}
                {myReview ? <Notice tone="ok">You left a {myReview.rating}★ review.</Notice> : <ReviewForm id={order.publicId} about={other} />}
              </div>
            </Panel>
          )}

          {(st === "refunded" || st === "cancelled") && (
            <Notice tone="info">
              {st === "refunded" ? `This order was refunded: ${held ? "Escrow.com returns the buyer's payment" : `${formatUsd(order.buyerTotalCents)} goes back to the buyer's card`}.` : "This order was cancelled."}
              {openDispute?.decisionNote && ` Decision: ${openDispute.decisionNote}`}
            </Notice>
          )}

          <Panel title={`Messages with ${other}`}>
            <Thread conversationId={convo.id} userId={user.id} />
          </Panel>
        </div>

        <aside className={s.col}>
          <Panel title="Money">
            <div className={s.money}>
              <span>Price</span><b>{formatUsd(order.priceCents)}</b>
              <span>{feeName} ({feeBy})</span><b>{formatUsd(order.feeCents)}</b>
              <span>Buyer pays</span><b>{formatUsd(order.buyerTotalCents)}</b>
              <span>Seller receives</span><b>{formatUsd(order.sellerNetCents)}</b>
            </div>
          </Panel>
          <Panel title="History">
            <ul className={s.events}>
              {events.filter((e) => !QUIET.test(e.kind)).map((e) => (
                <li key={e.id}>
                  <time dateTime={e.createdAt.toISOString()}>{when(e.createdAt)}</time>
                  {EVENT_TEXT[e.kind] ?? e.kind}
                  {e.note && e.kind.startsWith("dispute") ? `: ${e.note}` : ""}
                </li>
              ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
