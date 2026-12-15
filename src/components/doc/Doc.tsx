import type { ReactNode } from "react";
import s from "./doc.module.css";

export function Doc({ kicker, title, intro, updated, children }: { kicker: string; title: string; intro?: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <article>
      <header className={s.head}>
        <div className="wrap">
          <span className="kicker">{kicker}</span>
          <h1>{title}</h1>
          {intro && <p className={s.intro}>{intro}</p>}
          {updated && <p className="mono muted">Last updated {updated}</p>}
        </div>
      </header>
      <div className={`wrap ${s.body}`}>{children}</div>
    </article>
  );
}
