import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { listings, offers } from "@/db/schema";
import { createOrder, EscrowError } from "@/lib/escrow/orders";
import { formatUsd } from "@/lib/money";
import { notify } from "@/lib/notify";
import { conversationFor, eventMessage } from "./chat";

export const OFFER_HOURS = 48;
export class OfferError extends Error {}

const expiry = () => new Date(Date.now() + OFFER_HOURS * 3_600_000);

export async function makeOffer(listingId: string, buyerId: string, amountCents: number) {
  const [listing] = await db.select().from(listings).where(eq(listings.id, listingId));
  if (!listing || listing.status !== "live") throw new OfferError("This listing is not taking offers right now.");
  if (listing.sellerId === buyerId) throw new OfferError("You can't make an offer on your own listing.");
  if (!listing.openToOffers) throw new OfferError("The seller is not taking offers on this listing.");
  if (amountCents >= listing.priceCents) throw new OfferError("That is the full price or more. Use Buy now instead.");
  if (listing.minOfferCents && amountCents < listing.minOfferCents) {
    throw new OfferError(`The seller doesn't look at offers below ${formatUsd(listing.minOfferCents)}.`);
  }
  if (amountCents < listing.priceCents * 0.3) throw new OfferError("Offers below 30% of the price are blocked.");

  const convo = await conversationFor(listingId, buyerId);
  const [existing] = await db
    .select()
    .from(offers)
    .where(and(eq(offers.listingId, listingId), eq(offers.buyerId, buyerId), eq(offers.status, "open")));

  if (existing) {
    await db
      .update(offers)
      .set({ amountCents, lastBy: "buyer", expiresAt: expiry(), updatedAt: new Date() })
      .where(eq(offers.id, existing.id));
  } else {
    await db.insert(offers).values({ listingId, buyerId, amountCents, lastBy: "buyer", expiresAt: expiry() });
  }
  await eventMessage(convo.id, `Offer: ${formatUsd(amountCents)}`);
  await notify(listing.sellerId, {
    title: `New offer: ${formatUsd(amountCents)}`,
    body: listing.title,
    href: "/account/offers",
    email: true,
  });
  return convo;
}

type Reply = { action: "accept" } | { action: "decline" } | { action: "withdraw" } | { action: "counter"; amountCents: number };

export async function replyToOffer(offerId: string, userId: string, reply: Reply) {
  const [offer] = await db.select().from(offers).where(eq(offers.id, offerId));
  if (!offer) throw new OfferError("Offer not found.");
  const [listing] = await db.select().from(listings).where(eq(listings.id, offer.listingId));
  if (!listing) throw new OfferError("Offer not found.");

  const side = userId === offer.buyerId ? "buyer" : userId === listing.sellerId ? "seller" : null;
  if (!side) throw new OfferError("Offer not found.");
  if (offer.status !== "open") throw new OfferError("This offer is closed.");
  if (offer.expiresAt < new Date()) throw new OfferError("This offer has expired.");

  const convo = await conversationFor(listing.id, offer.buyerId);
  const other = side === "buyer" ? listing.sellerId : offer.buyerId;
  // only the side that did not name the current amount can accept it or counter it
  const theirMove = offer.lastBy !== side;

  switch (reply.action) {
    case "withdraw": {
      if (side !== "buyer") throw new OfferError("Only the buyer can withdraw an offer.");
      await db.update(offers).set({ status: "withdrawn", updatedAt: new Date() }).where(eq(offers.id, offerId));
      await eventMessage(convo.id, "Offer withdrawn");
      return { order: null };
    }
    case "decline": {
      await db.update(offers).set({ status: "declined", updatedAt: new Date() }).where(eq(offers.id, offerId));
      await eventMessage(convo.id, `Offer of ${formatUsd(offer.amountCents)} declined`);
      await notify(other, { title: "Your offer was declined", body: listing.title, href: `/listing/${listing.publicId}` });
      return { order: null };
    }
    case "counter": {
      if (!theirMove) throw new OfferError("Wait for the other side to answer.");
      if (reply.amountCents >= listing.priceCents && side === "seller") throw new OfferError("A counter has to be below the listed price.");
      if (reply.amountCents < 1000) throw new OfferError("Enter a real amount.");
      await db
        .update(offers)
        .set({ amountCents: reply.amountCents, lastBy: side, expiresAt: expiry(), updatedAt: new Date() })
        .where(eq(offers.id, offerId));
      await eventMessage(convo.id, `Counter-offer: ${formatUsd(reply.amountCents)}`);
      await notify(other, { title: `Counter-offer: ${formatUsd(reply.amountCents)}`, body: listing.title, href: "/account/offers", email: true });
      return { order: null };
    }
    case "accept": {
      if (!theirMove) throw new OfferError("Wait for the other side to answer.");
      let order;
      try {
        order = await createOrder(listing.id, offer.buyerId, { priceCents: offer.amountCents, offerId });
      } catch (err) {
        if (err instanceof EscrowError) throw new OfferError(err.message);
        throw err;
      }
      await db.update(offers).set({ status: "accepted", updatedAt: new Date() }).where(eq(offers.id, offerId));
      await eventMessage(convo.id, `Offer of ${formatUsd(offer.amountCents)} accepted. Waiting for payment into escrow.`);
      if (side === "seller") {
        await notify(offer.buyerId, {
          title: "Your offer was accepted: pay to secure it",
          body: `${listing.title} for ${formatUsd(offer.amountCents)}.`,
          href: `/orders/${order.publicId}`,
          email: true,
        });
      }
      return { order };
    }
  }
}

export async function expireOffers(now = new Date()) {
  const rows = await db
    .update(offers)
    .set({ status: "expired", updatedAt: now })
    .where(and(eq(offers.status, "open"), lt(offers.expiresAt, now)))
    .returning({ id: offers.id });
  return rows.length;
}
