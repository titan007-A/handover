"use client";

import { useEffect, useRef } from "react";
import { formatCount } from "@/lib/money";

const MS = 1400;

export function CountUp({ value, short }: { value: number; short?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const text = short ? formatCount(value) : String(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      watcher.disconnect();
      const from = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - from) / MS);
        const n = Math.round(value * (1 - (1 - p) ** 4));
        el.textContent = p === 1 ? text : short ? formatCount(n) : String(n);
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    watcher.observe(el);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, text, short]);

  return <span ref={ref}>{text}</span>;
}
