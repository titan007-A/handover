import type { ReactNode } from "react";
import s from "./auth.module.css";

export function AuthCard({ kicker, title, children, foot }: { kicker: string; title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.card}>
        <div className={`jewel ${s.head}`} data-glow>
          <p className="kicker">{kicker}</p>
          <h1>{title}</h1>
        </div>
        <div className={s.body}>{children}</div>
        {foot && <div className={s.foot}>{foot}</div>}
      </div>
    </div>
  );
}
