"use client";

import { useEffect, useRef, useState } from "react";
import { VOICES } from "@/lib/studio/brief";
import s from "./create.module.css";

// A list of narrators; each can be heard before it is picked.
export function Voices({ value, onPick, name, auto = true }: { value: string; onPick: (key: string) => void; name: string; auto?: boolean }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [heard, setHeard] = useState<string | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  function hear(key: string) {
    audio.current?.pause();
    if (heard === key) return setHeard(null);
    const sound = new Audio(`/voices/${key}.mp3`);
    audio.current = sound;
    sound.onended = () => setHeard(null);
    setHeard(key);
    sound.play().catch(() => setHeard(null));
  }

  return (
    <div className={s.voices}>
      {VOICES.filter((v) => auto || v.key !== "auto").map((v) => (
        <div key={v.key} className={s.voice}>
          <label>
            <input type="radio" name={name} value={v.key} checked={value === v.key} onChange={() => onPick(v.key)} />
            <span>
              <b>{v.label}</b>
              <small>{v.about}</small>
            </span>
          </label>
          {v.key !== "auto" && (
            <button type="button" onClick={() => hear(v.key)} aria-label={heard === v.key ? `Stop ${v.label}` : `Hear ${v.label}`} data-on={heard === v.key || undefined}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d={heard === v.key ? "M4 3h3v10H4zM9 3h3v10H9z" : "M4.5 2.5v11l9-5.5z"} />
              </svg>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
