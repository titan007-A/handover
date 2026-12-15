import { and, eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { conversations, listings, messages } from "@/db/schema";
import { hasFundedOrder } from "@/lib/escrow/orders";
import { notify } from "@/lib/notify";
import { maskContacts } from "./mask";

export class ChatError extends Error {}

export async function conversationFor(listingId: string, buyerId: string, tx: DbOrTx = db) {
  const [listing] = await tx.select({ sellerId: listings.sellerId }).from(listings).where(eq(listings.id, listingId));
  if (!listing) throw new ChatError("Listing not found.");
  if (listing.sellerId === buyerId) throw new ChatError("This is your own listing.");
  await tx.insert(conversations).values({ listingId, buyerId, sellerId: listing.sellerId }).onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(conversations)
    .where(and(eq(conversations.listingId, listingId), eq(conversations.buyerId, buyerId)));
  return row!;
}

export async function memberConversation(conversationId: string, userId: string) {
  const [row] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!row || (row.buyerId !== userId && row.sellerId !== userId)) return null;
  return row;
}

export async function postMessage(conversationId: string, senderId: string, body: string) {
  const convo = await memberConversation(conversationId, senderId);
  if (!convo) throw new ChatError("Conversation not found.");
  const text = body.trim().slice(0, 2000);
  if (!text) throw new ChatError("Write a message first.");

  const paid = await hasFundedOrder(convo.listingId, convo.buyerId);
  const { text: shown, masked } = paid ? { text, masked: false } : maskContacts(text);

  await db.insert(messages).values({ conversationId, senderId, body: shown, masked });
  await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, conversationId));

  const to = senderId === convo.buyerId ? convo.sellerId : convo.buyerId;
  await notify(to, { title: "New message", body: shown.slice(0, 140), href: `/account/messages/${conversationId}` });
  return { masked };
}

export async function eventMessage(conversationId: string, body: string, tx: DbOrTx = db) {
  await tx.insert(messages).values({ conversationId, senderId: null, kind: "event", body });
  await tx.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, conversationId));
}
