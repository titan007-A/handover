"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Keeps the list current while something in it is still being made.
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 10_000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
