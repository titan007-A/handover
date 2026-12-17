"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VideoView } from "@/lib/studio/types";

type Content = NonNullable<VideoView["content"]>;

// Follows one video: often while something is happening, not at all once it is done.
export function useVideo(id: string) {
  const [view, setView] = useState<VideoView | null>(null);
  const [content, setContent] = useState<Content | null>(null);
  const [lost, setLost] = useState(false);
  const [round, setRound] = useState(0);
  const seen = useRef("");
  const latest = useRef(0);

  // Says how long to wait before asking again, or null when there is nothing to wait for.
  const pull = useCallback(async (): Promise<number | null> => {
    const turn = ++latest.current;
    try {
      const res = await fetch(`/api/create/${id}?seen=${seen.current}`);
      if (res.status === 404) {
        setLost(true);
        return null;
      }
      if (!res.ok) return 10_000;
      const next = (await res.json()) as VideoView;
      if (turn !== latest.current) return 2500;
      if (next.content) {
        seen.current = next.version;
        setContent(next.content);
      }
      setView(next);
      if (next.away) return 15_000;
      return next.state === "working" || next.state === "waiting" || next.file.state === "making" ? 2500 : null;
    } catch {
      return 10_000;
    }
  }, [id]);

  useEffect(() => {
    let over = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      clearTimeout(timer);
      const wait = await pull();
      if (!over && wait) timer = setTimeout(ask, document.hidden ? Math.max(wait, 15_000) : wait);
    };
    void ask();
    const back = () => {
      if (!document.hidden) void ask();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [pull, round]);

  const refresh = useCallback(async () => {
    await pull();
    setRound((n) => n + 1);
  }, [pull]);

  return { view, content, lost, refresh };
}
