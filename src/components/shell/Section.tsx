"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkButton } from "@/components/ui";
import s from "./shell.module.css";

type Section = "create" | "market" | null;

// The site has two halves. Account, sign-in and help pages belong to neither.
const NEITHER = /^\/(account|admin|login|signup|forgot|reset|verify|help|terms|privacy)(\/|$)/;

function useSection(): Section {
  const path = usePathname();
  if (path === "/" || NEITHER.test(path)) return null;
  return path === "/create" || path.startsWith("/create/") ? "create" : "market";
}

const LINKS = {
  create: [
    ["/create", "New video"],
    ["/create/videos", "Your videos"],
  ],
  market: [
    ["/browse", "Browse"],
    ["/instagram", "Instagram"],
    ["/youtube", "YouTube"],
    ["/tiktok", "TikTok"],
    ["/how-it-works", "How escrow works"],
  ],
} as const;

export function SectionSwitch() {
  const section = useSection();
  if (usePathname() === "/") return null;
  return (
    <nav className={s.switch} aria-label="Parts of the site">
      <Link href="/create" data-part="create" aria-current={section === "create" ? "true" : undefined}>Create</Link>
      <Link href="/market" data-part="market" aria-current={section === "market" ? "true" : undefined}>Market</Link>
    </nav>
  );
}

export function SectionNav() {
  const section = useSection();
  const path = usePathname();
  if (!section) return null;
  return (
    <nav className={s.nav} aria-label={section === "create" ? "Create" : "Market"}>
      {LINKS[section].map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function HeaderAction() {
  const section = useSection();
  if (section !== "market") return null;
  return (
    <>
      <Link href="/browse" className={`${s.iconBtn} ${s.mobileOnly}`} aria-label="Search listings">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M12.5 12.5 18 18" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      </Link>
      <LinkButton href="/sell" variant="primary" size="small" className={s.desktopOnly}>
        Sell an account
      </LinkButton>
    </>
  );
}
