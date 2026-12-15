import { eq } from "drizzle-orm";
import Link from "next/link";
import { orders, ORDER_STATUS, type OrderStatus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { OrdersTable } from "./OrdersTable";
import { orderRows } from "./query";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Orders" };

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const filter = ORDER_STATUS.find((st) => st === status) as OrderStatus | undefined;
  const rows = await orderRows(filter ? eq(orders.status, filter) : undefined);

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Orders</h1>
      </div>
      <nav className={s.inline} aria-label="Filter by status">
        <Link href="/admin/orders">All</Link>
        {ORDER_STATUS.map((st) => (
          <Link key={st} href={`/admin/orders?status=${st}`} aria-current={st === filter ? "page" : undefined}>
            {st.replace("_", " ")}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? <p className="muted">No orders.</p> : <OrdersTable rows={rows} />}
    </div>
  );
}
