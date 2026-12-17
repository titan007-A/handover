import { LinkButton, Notice, Panel } from "@/components/ui";
import type { Agreement as Row, Terms } from "@/lib/escrow/agreement";
import { clauses } from "@/lib/escrow/agreement-pdf";
import { SignForm } from "./parts";
import s from "./order.module.css";

type Props = { id: string; row: Row | null; terms: Terms; isBuyer: boolean; canDownload: boolean };

// The written agreement for Escrow.com: read, sign, and follow where it went.
export function Agreement({ id, row, terms, isBuyer, canDownload }: Props) {
  const mine = isBuyer ? row?.buyerSignature : row?.sellerSignature;
  const theirs = isBuyer ? row?.sellerSignature : row?.buyerSignature;
  const other = isBuyer ? "seller" : "buyer";
  const sent = row?.sent.filter((d) => d.version === row.version) ?? [];
  const again = row && row.version > 1 && !mine;

  return (
    <Panel title={mine ? "Sale agreement" : "Sign the sale agreement"}>
      <div className={s.stack}>
        {again && <Notice tone="err">Escrow.com did not accept the last copy. Check that your name is exactly as on your ID, then sign again.</Notice>}
        {!mine && <p>Escrow.com asks the buyer and the seller of a social account for a signed agreement. Sign here and we hand it in for you.</p>}
        {mine && (
          <ul className={s.checklist}>
            {[
              [`You signed as ${mine.name}`, true],
              [theirs ? `The ${other} signed` : `Waiting for the ${other} to sign`, Boolean(theirs)],
              [sent.length ? "Handed in at Escrow.com" : "We hand it in as soon as Escrow.com asks for it", sent.length > 0],
            ].map(([text, on]) => (
              <li key={String(text)}>
                <div className={s.row}>
                  <span className={s.box} data-on={on}>{on ? "✓" : ""}</span>
                  <span>{text}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <details className={s.terms} open={!mine}>
          <summary>{mine ? "Read the agreement" : "The agreement"}</summary>
          <ol>
            {clauses(terms).map(([title, text]) => (
              <li key={title}>
                <b>{title}.</b> {text}
              </li>
            ))}
          </ol>
        </details>
        {!mine && <SignForm id={id} />}
        {mine && theirs && canDownload && (
          <LinkButton href={`/orders/${id}/agreement`} prefetch={false} target="_blank">Open the signed copy (PDF)</LinkButton>
        )}
        {mine && theirs && !canDownload && <p className="muted">You can download the signed copy once the payment is held by Escrow.com.</p>}
      </div>
    </Panel>
  );
}
