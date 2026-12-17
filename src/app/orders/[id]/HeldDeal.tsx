import { Panel, LinkButton } from "@/components/ui";
import type { OrderStatus } from "@/db/schema";
import { formatUsd } from "@/lib/money";
import { CHECK_DAYS, type Deal } from "@/lib/payments/escrowcom";
import { checkEscrowCom } from "./actions";
import { ActionButton } from "./parts";
import s from "./order.module.css";

// What this person has to do on Escrow.com next, if anything.
function nextStep(deal: Deal, isBuyer: boolean, status: OrderStatus) {
  if (isBuyer) {
    if (status === "awaiting_payment") return deal.paymentSent && deal.buyer.needsDetails ? "Confirm who you are on Escrow.com" : null;
    if (deal.rejected) return "Return the account on Escrow.com";
    if (deal.shipped && !deal.accepted) return "See the deal on Escrow.com";
    return null;
  }
  if (!deal.draft && !deal.seller.agreed) return "Agree to the deal on Escrow.com";
  if (!deal.bankChosen) return "Add bank details on Escrow.com";
  if (deal.seller.needsDetails) return "Confirm who you are on Escrow.com";
  if (status === "inspecting" && !deal.shipped) return "Mark it as sent on Escrow.com";
  if (deal.rejected) return "Answer the rejection on Escrow.com";
  return null;
}

type Props = { id: string; deal: Deal | null; isBuyer: boolean; status: OrderStatus; asks: string[] };

export function HeldDeal({ id, deal, isBuyer, status, asks }: Props) {
  const me = deal && (isBuyer ? deal.buyer : deal.seller);
  const todo = deal && nextStep(deal, isBuyer, status);
  const rows: [string, boolean][] = [
    ["Both sides agreed to the deal", Boolean(deal?.buyer.agreed && deal.seller.agreed)],
    ["Buyer confirmed who they are", Boolean(deal && !deal.buyer.needsDetails)],
    ["Seller confirmed who they are and added a bank account", Boolean(deal?.bankChosen && !deal.seller.needsDetails)],
    [deal?.paymentSent && !deal.secured ? "Payment on its way to Escrow.com" : "Payment held by Escrow.com", Boolean(deal?.secured)],
    ["Seller sent the account", Boolean(deal?.shipped)],
    ["Buyer received the account", Boolean(deal?.received)],
    deal?.rejected ? ["Buyer rejected the account", true] : ["Buyer accepted; Escrow.com pays the seller", Boolean(deal?.accepted)],
  ];

  return (
    <Panel title="On Escrow.com">
      <div className={s.stack}>
        <ul className={s.checklist}>
          {rows.map(([text, on]) => (
            <li key={text}>
              <div className={s.row}>
                <span className={s.box} data-on={on}>{on ? "✓" : ""}</span>
                <span>{text}</span>
              </div>
            </li>
          ))}
        </ul>
        {todo && me && (
          <>
            <LinkButton href={me.link} variant="primary" block target="_blank" rel="noreferrer">{todo}</LinkButton>
            <p className="muted">Sign in there with the email address of your Handover account.</p>
          </>
        )}
        {asks.length > 0 && me && (
          <p>
            Escrow.com also asks you for: {asks.join(", ")}. <a href={me.link} target="_blank" rel="noreferrer">Send it there</a>
          </p>
        )}
        {deal && !deal.secured && (deal.buyer.needsDetails || deal.seller.needsDetails || !deal.bankChosen) && (
          <p>The payment only clears once Escrow.com knows who both of you are and where to pay the seller. It may ask for an ID.</p>
        )}
        <p className="muted">
          Escrow.com holds the money, not Handover. It pays the seller when the buyer accepts, or {CHECK_DAYS} days after the buyer marks the account as received.
          {me && me.feeCents > 0 && ` Its own fee, ${formatUsd(me.feeCents)}, is paid by you.`}
        </p>
        <ActionButton action={checkEscrowCom.bind(null, id)} label="Check for updates" />
      </div>
    </Panel>
  );
}
