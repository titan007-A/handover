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
              <LogoMark /> Handover
            </span>
            <p>Make animated videos, and buy or sell creator accounts with the money held in escrow.</p>
          </div>
          <div>
            <h2>Create</h2>
            <ul>
              <li><Link href="/create">Make a video</Link></li>
              <li><Link href="/create/videos">Your videos</Link></li>
            </ul>
          </div>
          <div>
            <h2>Market</h2>
            <ul>
              <li><Link href="/instagram">Instagram</Link></li>
              <li><Link href="/youtube">YouTube</Link></li>
              <li><Link href="/tiktok">TikTok</Link></li>
              <li><Link href="/market">Marketplace</Link></li>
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
