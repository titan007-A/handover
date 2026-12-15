"use server";

import { and, count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { savedSearches } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { parseParams, toParams } from "@/lib/search/parse";

const MAX_SAVED = 20;

export async function saveSearch(form: FormData) {
  const user = await requireUser("/browse");
  // re-parse so only a canonical query is stored, whatever the form sent
  const raw = String(form.get("query") ?? "").slice(0, 1000);
  const query = toParams({ ...parseParams(Object.fromEntries(new URLSearchParams(raw))), page: 1 }).toString();

  const [existing] = await db
    .select({ id: savedSearches.id })
    .from(savedSearches)
    .where(and(eq(savedSearches.userId, user.id), eq(savedSearches.query, query)));
  if (!existing) {
    const [row] = await db.select({ n: count() }).from(savedSearches).where(eq(savedSearches.userId, user.id));
    if ((row?.n ?? 0) >= MAX_SAVED) redirect("/account/saved?full=1");
    await db.insert(savedSearches).values({ userId: user.id, query });
  }
  redirect("/account/saved?added=1");
}

export async function deleteSavedSearch(id: string) {
  const user = await requireUser("/account/saved");
  await db.delete(savedSearches).where(and(eq(savedSearches.id, id), eq(savedSearches.userId, user.id)));
  redirect("/account/saved");
}
