"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import s from "@/app/account/account.module.css";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/queue", label: "Review queue" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/disputes", label: "Disputes" },
  { href: "/admin/payouts", label: "Payouts" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/videos", label: "Videos" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/emails", label: "Emails" },
  { href: "/admin/audit", label: "Audit log" },
];

export function Tabs() {
  const path = usePathname();
  return (
    <nav className={s.tabs} aria-label="Admin">
      <ul className="wrap">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} aria-current={(t.href === "/admin" ? path === t.href : path.startsWith(t.href)) ? "page" : undefined}>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
