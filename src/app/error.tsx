"use client";

import { Button } from "@/components/ui";
import s from "@/components/doc/doc.module.css";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className={`wrap ${s.missing}`}>
      <span className="kicker">Error</span>
      <h1>Something broke</h1>
      <p>It has been logged. Try again, and if it keeps happening, come back in a few minutes.</p>
      <Button variant="primary" onClick={reset}>Try again</Button>
    </div>
  );
}
