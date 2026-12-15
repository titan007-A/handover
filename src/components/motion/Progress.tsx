"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { LogoMark } from "@/components/shell/Logo";
import s from "./motion.module.css";

const GIVE_UP_MS = 12_000;

// Feedback between a click and the next page: a line at the top straight away, and a seal
// if the page takes longer than a moment (the delay is in the CSS).
export function Progress() {
  const root = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const query = useSearchParams().toString();
  const here = useRef(`${path}?${query}`);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;

    const start = (to: URL) => {
      if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
      el.dataset.phase = "loading";
      clearTimeout(timer);
      timer = setTimeout(() => delete el.dataset.phase, GIVE_UP_MS);
    };
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (a?.href && !a.target && !a.hasAttribute("download")) start(new URL(a.href));
    };
    const submit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      const to = new URL(form.action);
      if (form.method !== "get" || to.origin !== location.origin) return;
      to.search = new URLSearchParams([...new FormData(form)].map(([k, v]) => [k, String(v)])).toString();
      start(to);
    };

    document.addEventListener("click", click);
    document.addEventListener("submit", submit);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", click);
      document.removeEventListener("submit", submit);
    };
  }, []);

  useEffect(() => {
    const now = `${path}?${query}`;
    if (here.current === now) return;
    here.current = now;
    if (root.current?.dataset.phase) root.current.dataset.phase = "done";
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.getElementById("main")?.animate({ opacity: [0.2, 1] }, { duration: 380, easing: "ease-out" });
    }
  }, [path, query]);

  return (
    <div ref={root} className={s.progress} aria-hidden="true">
      <i />
      <div className={s.seal}>
        <LogoMark size={30} />
      </div>
    </div>
  );
}
