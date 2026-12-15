import Link from "next/link";
import { LogoMark } from "./Logo";
import s from "./shell.module.css";

export function Footer() {
  return (
    <footer className={s.footer}>
      <div className="wrap">
        <div className={s.cols}>
          <div className={s.brandCol}>
            <span className={s.footLogo}>
              <LogoMark /> HANDOVER
            </span>
            <p>Buy and sell creator accounts with the money held in escrow until the account is yours.</p>
          </div>
          <div>
            <h2>Market</h2>
            <ul>
              <li><Link href="/instagram">Instagram</Link></li>
              <li><Link href="/youtube">YouTube</Link></li>
              <li><Link href="/tiktok">TikTok</Link></li>
              <li><Link href="/browse">All listings</Link></li>
            </ul>
          </div>
          <div>
            <h2>Handover</h2>
            <ul>
              <li><Link href="/how-it-works">How escrow works</Link></li>
              <li><Link href="/fees">Fees</Link></li>
              <li><Link href="/sell">Sell an account</Link></li>
              <li><Link href="/help">Help</Link></li>
            </ul>
          </div>
          <div>
            <h2>Legal</h2>
            <ul>
              <li><Link href="/terms">Terms</Link></li>
              <li><Link href="/privacy">Privacy</Link></li>
            </ul>
          </div>
        </div>
        <div className={s.fine}>
          <span>© {new Date().getFullYear()} Handover</span>
          <span>Not affiliated with Instagram, YouTube or TikTok.</span>
        </div>
      </div>
    </footer>
  );
}
