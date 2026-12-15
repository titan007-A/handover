import { desc, eq, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { listings, orders, users } from "@/db/schema";

export async function orderRows(where?: SQL) {
  const buyer = alias(users, "buyer");
  const seller = alias(users, "seller");
  return db
    .select({
      publicId: orders.publicId,
      status: orders.status,
      title: listings.title,
      buyer: buyer.username,
      seller: seller.username,
      totalCents: orders.buyerTotalCents,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .innerJoin(listings, eq(listings.id, orders.listingId))
    .innerJoin(buyer, eq(buyer.id, orders.buyerId))
    .innerJoin(seller, eq(seller.id, orders.sellerId))
    .where(where)
    .orderBy(desc(orders.updatedAt))
    .limit(200);
}
