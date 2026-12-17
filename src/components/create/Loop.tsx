"use client";

import { useEffect, useRef } from "react";

// A short silent sample. It only plays while it is on screen, and shows its still picture to
// people who ask for less motion.
export function Loop({ look, className, eager = false }: { look: string; className?: string; eager?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void video.play().catch(() => {});
      else video.pause();
    });
    watcher.observe(video);
    return () => watcher.disconnect();
  }, [look]);

  return (
    <video
      key={look}
      ref={ref}
      className={className}
      src={`/looks/${look}.mp4`}
      poster={`/looks/${look}.webp`}
      preload={eager ? "auto" : "none"}
      width={360}
      height={640}
      muted
      loop
      playsInline
      disablePictureInPicture
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
