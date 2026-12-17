"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { PlayerData } from "@/lib/studio/types";
import s from "./create.module.css";

const FILES = "/api/create/files/";
// the first words are up by now; an empty first frame says nothing
const COVER_AT = 1.2;

export type PreviewHandle = { playFrom: (seconds: number) => void };

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// The video, drawn live by the same page the studio films to make the file.
export function Preview({ data, sound, busy, ref }: { data: PlayerData; sound: string; busy?: React.ReactNode; ref?: Ref<PreviewHandle> }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const from = useRef({ at: 0, t: 0 });
  const fresh = useRef(true);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const length = data.duration;

  const tell = useCallback((message: object) => frame.current?.contentWindow?.postMessage(message, window.location.origin), []);

  const load = useCallback(() => {
    tell({
      type: "load",
      data,
      t: 0,
      fontBase: `${FILES}player/`,
      emojiFont: `${FILES}player/NotoColorEmoji.ttf`,
      imageBase: `${FILES}pictures/`,
      mapBase: `${FILES}animation-map/`,
    });
  }, [data, tell]);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === "player") load();
      if (e.data?.type === "ready") {
        const cover = Math.min(COVER_AT, length);
        fresh.current = true;
        setReady(true);
        setT(cover);
        tell({ type: "seek", t: cover });
      }
    };
    window.addEventListener("message", hear);
    load();
    return () => window.removeEventListener("message", hear);
  }, [load, length, tell]);

  useEffect(() => {
    if (!playing) return;
    const voice = audio.current;
    let next = 0;
    const tick = () => {
      const now = from.current.t + (performance.now() - from.current.at) / 1000;
      if (now >= length) {
        setPlaying(false);
        setT(length);
        return;
      }
      // the picture keeps time; the sound joins as soon as it has loaded
      if (voice && voice.readyState >= 2) {
        if (voice.paused) void voice.play().catch(() => {});
        if (Math.abs(voice.currentTime - now) > 0.25) voice.currentTime = now;
      }
      setT(now);
      tell({ type: "seek", t: now });
      next = requestAnimationFrame(tick);
    };
    next = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(next);
      voice?.pause();
    };
  }, [playing, length, tell]);

  const go = useCallback(
    (to: number, play: boolean) => {
      const at = Math.min(Math.max(0, to), length);
      fresh.current = false;
      from.current = { at: performance.now(), t: at };
      setT(at);
      tell({ type: "seek", t: at });
      if (audio.current) {
        audio.current.currentTime = at;
        // asked for in the click itself, or a phone will not allow it
        if (play) void audio.current.play().catch(() => {});
      }
      setPlaying(play);
    },
    [length, tell],
  );

  useImperativeHandle(ref, () => ({ playFrom: (at) => go(at, true) }), [go]);

  const toggle = () => (playing ? setPlaying(false) : go(fresh.current || t >= length - 0.05 ? 0 : t, true));

  return (
    <div className={s.preview}>
      <div className={s.phone}>
        <iframe ref={frame} src={`${FILES}player/player.html?mode=preview`} title="Your video" tabIndex={-1} />
        {!busy && (
          <button type="button" className={s.tap} onClick={toggle} disabled={!ready} aria-label={playing ? "Pause" : "Play"} data-playing={playing || undefined}>
            {ready ? (
              <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
                <path d={playing ? "M8 5h5v20H8zM17 5h5v20h-5z" : "M9 4.5v21l17-10.5z"} />
              </svg>
            ) : (
              <span>Opening…</span>
            )}
          </button>
        )}
        {busy && <div className={s.over}>{busy}</div>}
      </div>
      <audio ref={audio} src={sound} preload="auto" />
      <div className={s.scrub}>
        <input type="range" min={0} max={length} step={0.05} value={t} onChange={(e) => go(Number(e.target.value), false)} disabled={!ready || Boolean(busy)} aria-label="Place in the video" aria-valuetext={clock(t)} />
        <span>
          {clock(t)} / {clock(length)}
        </span>
      </div>
    </div>
  );
}
