"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/shell/Logo";
import { Rosette } from "./Rosette";
import s from "./motion.module.css";

// The page behind is still easing in when the curtain is gone, and its timing hangs on this element.
const LINGER_MS = 700;

let played = false;

// Opening screen on the home page. The cookie lasts for the browser session, so the server
// leaves this out from the second load; `played` covers going back to a cached copy of the page.
export function Intro() {
  const [over, setOver] = useState(() => played);

  useEffect(() => {
    played = true;
    document.cookie = "intro=1; path=/; samesite=lax";
  }, []);

  if (over) return null;
  return (
    <div className={s.intro} data-intro aria-hidden="true" onAnimationEnd={(e) => e.target === e.currentTarget && setTimeout(setOver, LINGER_MS, true)}>
      <Rosette rings={14} className={s.introRosette} />
      <div className={s.introName}>
        <LogoMark size={54} />
        <span>Handover</span>
      </div>
    </div>
  );
}
