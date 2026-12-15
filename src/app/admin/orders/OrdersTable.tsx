import Link from "next/link";
import { Badge } from "@/components/ui";
import { formatUsd } from "@/lib/money";
import s from "../admin.module.css";

export type OrderRow = {
  publicId: string;
  status: string;
  title: string;
  buyer: string;
  seller: string;
  totalCents: number;
  updatedAt: Date;
};

export function OrdersTable({ rows }: { rows: OrderRow[] }) {
  return (
    <div className={s.scroll}>
      <table className={s.table}>
        <thead>
          <tr>
            <th>Order</th>
            <th>Account</th>
            <th>Buyer</th>
            <th>Seller</th>
            <th>Total</th>
            <th>Status</th>
            <th>Updated</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.publicId}>
              <td className="mono"><Link href={`/admin/orders/${r.publicId}`}>{r.publicId}</Link></td>
              <td>{r.title}</td>
              <td>{r.buyer}</td>
              <td>{r.seller}</td>
              <td className="mono">{formatUsd(r.totalCents)}</td>
              <td><Badge tone={r.status === "disputed" ? "danger" : r.status === "completed" ? "money" : "plain"}>{r.status.replace("_", " ")}</Badge></td>
              <td className="mono">{r.updatedAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
