"use client";

import { LOOKS, type Look } from "@/lib/studio/brief";
import { Loop } from "./Loop";
import s from "./create.module.css";

export function Looks({ value, onPick, keys, disabled }: { value: string; onPick: (key: Look) => void; keys?: Look[]; disabled?: boolean }) {
  return (
    <div className={s.looks} role="radiogroup" aria-label="Look">
      {LOOKS.filter((l) => !keys || keys.includes(l.key)).map((l) => (
        <label key={l.key} className={s.look}>
          <input type="radio" name="look" value={l.key} checked={value === l.key} onChange={() => onPick(l.key)} disabled={disabled} />
          <span className={s.sample}>
            {l.key === "auto" ? (
              <span className={s.mix} aria-hidden="true">
                {["map", "story", "glow", "paper"].map((k) => (
                  <span key={k} style={{ backgroundImage: `url(/looks/${k}.webp)` }} />
                ))}
              </span>
            ) : (
              <Loop look={l.key} />
            )}
          </span>
          <b>{l.label}</b>
          <small>{l.about}</small>
        </label>
      ))}
    </div>
  );
}
