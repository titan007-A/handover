"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import s from "./shell.module.css";

// A <details> menu works without JavaScript; this only closes it after a navigation.
export function Menu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  const query = useSearchParams();

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path, query]);

  return (
    <details ref={ref} className={`${s.menu} ${s.mobileOnly}`}>
      <summary className={s.iconBtn} aria-label="Menu">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" strokeWidth="2.2" />
        </svg>
      </summary>
      <div className={s.sheet}>{children}</div>
    </details>
  );
}
