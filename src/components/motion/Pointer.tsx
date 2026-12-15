"use client";

import { useEffect, useRef } from "react";
import s from "./motion.module.css";

const ACTIONS = "a, button, summary, label, select, [role=option]";
const TEXT = "input:not([type=checkbox], [type=radio]), textarea";
const MAX_TILT = 5;
const MAX_PULL = 6;

// One listener for every hover effect on the site. Elements opt in with data attributes:
// data-glow (light follows the pointer), data-tilt (leans), data-magnetic (is pulled).
export function Pointer() {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = ring.current;
    if (!el || !mouse || still) return;

    let x = 0;
    let y = 0;
    let ringX = 0;
    let ringY = 0;
    let frame = 0;
    let seen = false;
    let tilted: HTMLElement | null = null;
    let pulled: HTMLElement | null = null;

    const follow = () => {
      ringX += (x - ringX) * 0.2;
      ringY += (y - ringY) * 0.2;
      el.style.translate = `${ringX}px ${ringY}px`;
      frame = Math.abs(x - ringX) + Math.abs(y - ringY) > 0.2 ? requestAnimationFrame(follow) : 0;
    };

    const release = (node: HTMLElement | null, ...props: string[]) => {
      if (!node) return;
      delete node.dataset.live;
      for (const p of props) node.style.removeProperty(p);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !(e.target instanceof Element)) return;
      x = e.clientX;
      y = e.clientY;
      if (!seen) {
        seen = true;
        ringX = x;
        ringY = y;
        el.dataset.on = "";
      }
      el.dataset.over = e.target.closest(TEXT) ? "text" : e.target.closest(ACTIONS) ? "action" : "";
      if (!frame) frame = requestAnimationFrame(follow);

      for (let node = e.target.closest<HTMLElement>("[data-glow], [data-tilt]"); node; node = node.parentElement?.closest<HTMLElement>("[data-glow], [data-tilt]") ?? null) {
        const box = node.getBoundingClientRect();
        node.style.setProperty("--mx", `${x - box.left}px`);
        node.style.setProperty("--my", `${y - box.top}px`);
      }

      const tilt = e.target.closest<HTMLElement>("[data-tilt]");
      if (tilt !== tilted) release(tilted, "--rx", "--ry", "--mx", "--my");
      tilted = tilt;
      if (tilt) {
        const box = tilt.getBoundingClientRect();
        tilt.dataset.live = "";
        tilt.style.setProperty("--rx", `${(0.5 - (y - box.top) / box.height) * MAX_TILT}deg`);
        tilt.style.setProperty("--ry", `${((x - box.left) / box.width - 0.5) * MAX_TILT}deg`);
      }

      const pull = e.target.closest<HTMLElement>("[data-magnetic]");
      if (pull !== pulled) release(pulled, "--tx", "--ty");
      pulled = pull;
      if (pull) {
        const box = pull.getBoundingClientRect();
        pull.style.setProperty("--tx", `${((x - box.left) / box.width - 0.5) * MAX_PULL * 2}px`);
        pull.style.setProperty("--ty", `${((y - box.top) / box.height - 0.5) * MAX_PULL}px`);
      }
    };

    const press = () => {
      el.dataset.down = "";
    };
    const lift = () => {
      delete el.dataset.down;
    };
    const leave = () => {
      seen = false;
      delete el.dataset.on;
      release(tilted, "--rx", "--ry", "--mx", "--my");
      release(pulled, "--tx", "--ty");
      tilted = pulled = null;
    };

    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerdown", press);
    document.addEventListener("pointerup", lift);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("pointerup", lift);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div ref={ring} className={s.pointer} aria-hidden="true">
      <span />
    </div>
  );
}
