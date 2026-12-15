import Link from "next/link";
import { Suspense } from "react";
import { LinkButton } from "@/components/ui";
import { currentUser } from "@/lib/auth/session";
import { unreadCount } from "@/lib/notify";
import { signOut } from "@/app/(auth)/actions";
import { LogoMark } from "./Logo";
import { Menu } from "./Menu";
import s from "./shell.module.css";

const MARKET = [
  { href: "/instagram", label: "Instagram" },
  { href: "/youtube", label: "YouTube" },
  { href: "/tiktok", label: "TikTok" },
];

export async function Header() {
  const user = await currentUser();
  const unread = user ? await unreadCount(user.id) : 0;

  return (
    <header className={s.header}>
      <div className={`wrap ${s.bar}`}>
        <Link href="/" className={s.logo} aria-label="Handover, home">
          <LogoMark />
          Handover
        </Link>

        <nav className={s.nav} aria-label="Main">
          <Link href="/browse">Browse</Link>
          {MARKET.map((m) => (
            <Link key={m.href} href={m.href}>
              {m.label}
            </Link>
          ))}
          <Link href="/how-it-works">How escrow works</Link>
        </nav>

        <div className={s.right}>
          <Link href="/browse" className={`${s.iconBtn} ${s.mobileOnly}`} aria-label="Search listings">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
              <path d="M12.5 12.5 18 18" stroke="currentColor" strokeWidth="2.4" />
            </svg>
          </Link>

          {user ? (
            <Link href="/account" className={`${s.account} ${s.desktopOnly}`} aria-label="Your account">
              <span className={s.avatar}>{user.username.slice(0, 1)}</span>
              {unread > 0 && <span className={s.dot}>{unread > 9 ? "9+" : unread}</span>}
            </Link>
          ) : (
            <LinkButton href="/login" variant="ghost" size="small" className={s.desktopOnly}>
              Sign in
            </LinkButton>
          )}
          <LinkButton href="/sell" variant="primary" size="small" className={s.desktopOnly}>
            Sell an account
          </LinkButton>

          <Suspense>
            <Menu>
              <div className={s.sheetGroup}>
                <Link href="/browse">All listings</Link>
                {MARKET.map((m) => (
                  <Link key={m.href} href={m.href}>
                    {m.label}
                  </Link>
                ))}
              </div>
              <div className={s.sheetGroup}>
                <Link href="/sell">Sell an account</Link>
                <Link href="/how-it-works">How escrow works</Link>
                <Link href="/fees">Fees</Link>
              </div>
              <div className={s.sheetGroup}>
                {user ? (
                  <>
                    <Link href="/account">Your account{unread > 0 ? ` (${unread} new)` : ""}</Link>
                    <Link href="/account/messages">Messages</Link>
                    <Link href="/account/orders">Orders</Link>
                    {user.role === "admin" && <Link href="/admin">Admin</Link>}
                    <form action={signOut}>
                      <button type="submit">Sign out</button>
                    </form>
                  </>
                ) : (
                  <>
                    <Link href="/login">Sign in</Link>
                    <Link href="/signup">Create an account</Link>
                  </>
                )}
              </div>
            </Menu>
          </Suspense>
        </div>
      </div>
    </header>
  );
}
