"use client";

import { useEffect } from "react";

const TARGETS = "[data-reveal-each] > *";

// Blocks slide in the first time they are scrolled into view. Nothing is hidden beforehand,
// so the page is complete without scripts, in print and for anything already on screen.
export function Reveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const known = new WeakSet<Element>();
    const below = new WeakSet<Element>();

    const watcher = new IntersectionObserver((entries) => {
      let order = 0;
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) {
          below.add(target);
          continue;
        }
        watcher.unobserve(target);
        if (!below.has(target)) continue;
        target.animate([{ opacity: 0, translate: "0 34px" }, { opacity: 1, translate: "0 0" }], {
          duration: 750,
          delay: order++ * 80,
          easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
          fill: "backwards",
        });
      }
    });

    const scan = () => {
      for (const el of document.querySelectorAll(TARGETS)) {
        if (known.has(el)) continue;
        known.add(el);
        watcher.observe(el);
      }
    };
    scan();
    const added = new MutationObserver(scan);
    added.observe(document.getElementById("main") ?? document.body, { childList: true, subtree: true });

    return () => {
      added.disconnect();
      watcher.disconnect();
    };
  }, []);

  return null;
}
