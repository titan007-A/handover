"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import s from "./account.module.css";

const TABS = [
  { href: "/account", label: "Overview" },
  { href: "/account/listings", label: "Listings" },
  { href: "/account/offers", label: "Offers" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/messages", label: "Messages" },
  { href: "/account/saved", label: "Saved" },
  { href: "/account/wallet", label: "Wallet" },
  { href: "/account/settings", label: "Settings" },
];

export function Tabs() {
  const path = usePathname();
  const active = (href: string) => (href === "/account" ? path === href : path.startsWith(href));
  return (
    <nav className={s.tabs} aria-label="Account">
      <ul className="wrap">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} aria-current={active(t.href) ? "page" : undefined}>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
