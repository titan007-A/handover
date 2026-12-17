import { createHash } from "node:crypto";
import path from "node:path";
import PDFDocument from "pdfkit";
import { PLATFORM_RULES } from "@/lib/listings/platforms";
import { formatUsd } from "@/lib/money";
import { CHECK_DAYS } from "@/lib/payments/escrowcom";
import type { Platform } from "@/db/schema";
import type { Agreement, Signature, Terms } from "./agreement";

const font = (name: string) => path.join(process.cwd(), "src/assets/fonts", name);
const INK = "#0d211b";
const SOFT = "#55675f";
const LINE = "#c9d7d0";
const MARGIN = 52;

// The fonts draw Latin, Greek and Cyrillic; emoji in a listing title would come out as boxes.
const plain = (text: string) => text.replace(/[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}\p{N}\p{P}\p{Zs}$+<>=|]/gu, "").replace(/ {2,}/g, " ").trim();

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const moment = (iso: string) => `${day(iso)}, ${iso.slice(11, 19)} UTC`;

export function clauses(t: Terms): [string, string][] {
  const { label, audience } = PLATFORM_RULES[t.platform as Platform];
  const buyerFee = t.buyerTotalCents - t.priceCents;
  const feeBy = buyerFee === 0 ? "the Seller" : buyerFee === t.feeCents ? "the Buyer" : "the Buyer and the Seller in equal parts";
  return [
    ["What is sold", `The ${label} account ${t.account}, listed as "${plain(t.title)}", with about ${t.followers.toLocaleString("en-US")} ${audience} when it was listed. The sale covers the account, its content, its audience and every login detail needed to control it.`],
    ["Price", `The Buyer pays ${formatUsd(t.priceCents)} for the account. The Broker's fee is ${formatUsd(t.feeCents)} and is paid by ${feeBy}. In total the Buyer pays ${formatUsd(t.buyerTotalCents)} and the Seller receives ${formatUsd(t.sellerNetCents)}. Escrow.com's own fee comes on top and is shown before payment.`],
    ["Payment through escrow", "The Buyer pays into escrow at Escrow.com. Escrow.com holds the money and pays it out under its own instructions. The Broker never holds it."],
    ["Handover", "Once Escrow.com has secured the payment, the Seller gives the Buyer full control of the account: the login, the email address behind it and any phone number or second factor. The Seller keeps no access and no copy of the login details."],
    ["Checking the account", `The Buyer has ${CHECK_DAYS} days from receiving the account to check it and accept or reject it. If the Buyer rejects it, the Buyer returns it in the state in which it was received and the payment goes back to the Buyer.`],
    ["What the Seller promises", "The Seller is the rightful holder of the account, described it truthfully in the listing, and has not sold or promised it to anyone else. After the sale the Seller will not try to recover the account."],
    ["What the Buyer accepts", `${label} is not part of this agreement. Its rules may limit the transfer of accounts, and it can restrict or close an account at any time. After acceptance that risk is the Buyer's.`],
    ["Disputes", "The parties first try to settle a dispute through the Broker. Money in escrow is paid out or returned under the Escrow.com instructions that apply to the deal."],
    ["Electronic signatures", "The parties agree to sign electronically. Each signature below records the name typed by the person signed in to the account named here, with the time and network address."],
  ];
}

// What the two sides signed, so that a later change to the text would show.
const fingerprint = (a: Agreement) =>
  createHash("sha256").update(JSON.stringify([a.version, a.terms, a.buyerSignature, a.sellerSignature])).digest("hex");

export async function agreementPdf(a: Agreement): Promise<Uint8Array<ArrayBuffer>> {
  const { terms: t, buyerSignature, sellerSignature } = a;
  if (!buyerSignature || !sellerSignature) throw new Error("The agreement is not signed by both sides.");
  const last = buyerSignature.at > sellerSignature.at ? buyerSignature.at : sellerSignature.at;

  const doc = new PDFDocument({ size: "A4", margin: MARGIN, bufferPages: true, font: font("Inter-Regular.ttf"), info: { Title: `Sale agreement ${t.order}`, Author: t.broker, CreationDate: new Date(last) } });
  const chunks: Buffer[] = [];
  const done = new Promise<void>((resolve, reject) => doc.on("data", (c: Buffer) => chunks.push(c)).on("end", resolve).on("error", reject));
  doc.registerFont("text", font("Inter-Regular.ttf"));
  doc.registerFont("strong", font("Inter-SemiBold.ttf"));
  doc.registerFont("hand", font("PlayfairDisplay-BoldItalic.ttf"));
  const width = doc.page.width - MARGIN * 2;
  const rule = () => doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(0.7).strokeColor(LINE).stroke();

  doc.font("strong").fontSize(19).fillColor(INK).text("Agreement for the sale of a social media account");
  doc.font("text").fontSize(9.5).fillColor(SOFT).text(`Order ${t.order} on Handover · ${day(last)}${a.version > 1 ? ` · version ${a.version}` : ""}`, { paragraphGap: 14 });

  const parties: [string, string, string][] = [
    ["Seller", sellerSignature.name, `${t.seller.email} · Handover account ${t.seller.username}`],
    ["Buyer", buyerSignature.name, `${t.buyer.email} · Handover account ${t.buyer.username}`],
    ["Broker", t.broker, "runs the Handover marketplace and arranged this sale"],
  ];
  for (const [role, name, about] of parties) {
    const y = doc.y;
    doc.font("strong").fontSize(10).fillColor(INK).text(role, MARGIN, y, { width: 70 });
    doc.font("strong").text(name, MARGIN + 74, y, { width: width - 74 });
    doc.font("text").fontSize(9.5).fillColor(SOFT).text(about, MARGIN + 74, undefined, { width: width - 74, paragraphGap: 7 });
  }
  doc.x = MARGIN;
  doc.moveDown(0.4);
  rule();
  doc.moveDown(0.9);

  clauses(t).forEach(([title, text], i) => {
    doc.font("strong").fontSize(10).fillColor(INK).text(`${i + 1}. ${title}`, { paragraphGap: 1 });
    doc.font("text").fontSize(9.3).fillColor(INK).text(text, { lineGap: 1.4, paragraphGap: 6.5 });
  });

  const broker: Signature = { name: t.broker, at: last, ip: "" };
  const signed: [string, Signature][] = [["Seller", sellerSignature], ["Buyer", buyerSignature], ["Broker", broker]];
  const box = 92;
  if (doc.y + box + 30 > doc.page.height - MARGIN) doc.addPage();
  doc.moveDown(0.6);
  const top = doc.y;
  const column = (width - 32) / 3;
  signed.forEach(([role, sign], i) => {
    const x = MARGIN + i * (column + 16);
    doc.font("strong").fontSize(9.5).fillColor(SOFT).text(role, x, top, { width: column });
    doc.font("hand").fontSize(sign.name.length > 18 ? 12.5 : 16).fillColor(INK).text(sign.name, x, top + 18, { width: column, height: 34 });
    doc.moveTo(x, top + 54).lineTo(x + column, top + 54).lineWidth(0.7).strokeColor(INK).stroke();
    const how = sign.ip ? `Signed electronically\n${moment(sign.at)}\nfrom ${sign.ip}` : `Signed electronically\n${moment(sign.at)}`;
    doc.font("text").fontSize(7.8).fillColor(SOFT).text(how, x, top + 59, { width: column, lineGap: 1 });
  });

  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font("text").fontSize(7).fillColor(SOFT).text(`Page ${i + 1} of ${pages} · record ${fingerprint(a)}`, MARGIN, doc.page.height - 34, { width, lineBreak: false });
  }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}
