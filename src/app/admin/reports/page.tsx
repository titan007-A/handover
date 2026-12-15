import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { listings, reports, users } from "@/db/schema";
import { Badge, Button } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { closeReport } from "../actions";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Reports" };

const REASON: Record<string, string> = {
  not_owner: "Seller doesn't own it",
  fake_numbers: "Fake numbers",
  scam: "Asked to pay outside",
  prohibited: "Not allowed",
  other: "Other",
};

export default async function AdminReports() {
  await requireAdmin();
  const rows = await db
    .select({ report: reports, reporter: users.username, listing: { publicId: listings.publicId, title: listings.title, status: listings.status } })
    .from(reports)
    .innerJoin(users, eq(users.id, reports.reporterId))
    .leftJoin(listings, eq(listings.id, reports.listingId))
    .orderBy(desc(reports.createdAt))
    .limit(100);

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Reports</h1>
      </div>
      {rows.length === 0 ? (
        <div className={a.empty}><p>No reports.</p></div>
      ) : (
        <div className={a.rows}>
          {rows.map(({ report: r, reporter, listing }) => (
            <div key={r.id} className={a.row}>
              <div>
                {listing && <Link className={a.rowTitle} href={`/listing/${listing.publicId}`}>{listing.title}</Link>}
                <div className={a.rowMeta}>
                  <Badge tone={r.status === "open" ? "danger" : "plain"}>{REASON[r.reason] ?? r.reason}</Badge>
                  <span>by {reporter}</span>
                  <span>{r.createdAt.toLocaleDateString("en-GB")}</span>
                  {listing && <span>listing is {listing.status}</span>}
                </div>
                {r.details && <p className={s.pre}>{r.details}</p>}
              </div>
              {r.status === "open" && (
                <div className={a.rowActions}>
                  <form action={closeReport.bind(null, r.id, true)}>
                    <Button type="submit" size="small" variant="danger">Take down</Button>
                  </form>
                  <form action={closeReport.bind(null, r.id, false)}>
                    <Button type="submit" size="small" variant="ghost">Dismiss</Button>
                  </form>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
