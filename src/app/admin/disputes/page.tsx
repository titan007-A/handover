import { eq } from "drizzle-orm";
import { orders } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { OrdersTable } from "../orders/OrdersTable";
import { orderRows } from "../orders/query";
import a from "@/app/account/account.module.css";

export const metadata = { title: "Disputes" };

export default async function AdminDisputes() {
  await requireAdmin();
  const rows = await orderRows(eq(orders.status, "disputed"));
  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Open disputes</h1>
      </div>
      {rows.length === 0 ? <div className={a.empty}><p>No open disputes.</p></div> : <OrdersTable rows={rows} />}
    </div>
  );
}
