import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Hanken_Grotesk } from "next/font/google";
import { Suspense } from "react";
import { Pointer } from "@/components/motion/Pointer";
import { Progress } from "@/components/motion/Progress";
import { Reveal } from "@/components/motion/Reveal";
import { Footer } from "@/components/shell/Footer";
import { Header } from "@/components/shell/Header";
import { isSandbox } from "@/lib/env";
import shell from "@/components/shell/shell.module.css";
import "./globals.css";

const bodoni = Bodoni_Moda({ subsets: ["latin"], axes: ["opsz"], variable: "--font-bodoni", display: "swap" });
const hanken = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Handover: make videos, buy and sell creator accounts", template: "%s · Handover" },
  description:
    "Turn an idea into a finished animated video, or buy and sell Instagram, YouTube and TikTok accounts with the money held in escrow.",
  openGraph: { siteName: "Handover", type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#07291f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bodoni.variable} ${hanken.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {isSandbox() && (
          <div className={shell.sandbox}>
            <b>Test mode</b> · payments are simulated, no real money moves
          </div>
        )}
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <Suspense>
          <Progress />
        </Suspense>
        <Pointer />
        <Reveal />
      </body>
    </html>
  );
}
