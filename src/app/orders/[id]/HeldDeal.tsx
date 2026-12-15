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
    if (status === "awaiting_payment") return null;
    if (deal.rejected) return "Return the account on Escrow.com";
    if (deal.shipped && !deal.received) return "Mark it as received on Escrow.com";
    if (deal.received && !deal.accepted) return "Accept or reject on Escrow.com";
    return null;
  }
  if (!deal.draft && !deal.seller.agreed) return "Agree to the deal on Escrow.com";
  if (!deal.bankChosen || deal.seller.needsDetails) return "Add bank details on Escrow.com";
  if (status === "inspecting" && !deal.shipped) return "Mark it as sent on Escrow.com";
  if (deal.rejected) return "Answer the rejection on Escrow.com";
  return null;
}

export function HeldDeal({ id, deal, isBuyer, status }: { id: string; deal: Deal | null; isBuyer: boolean; status: OrderStatus }) {
  const me = deal && (isBuyer ? deal.buyer : deal.seller);
  const todo = deal && nextStep(deal, isBuyer, status);
  const rows: [string, boolean][] = [
    ["Both sides agreed to the deal", Boolean(deal?.buyer.agreed && deal.seller.agreed)],
    ["Seller added their details and bank account", Boolean(deal?.bankChosen && !deal.seller.needsDetails)],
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
        {deal && !deal.secured && !deal.bankChosen && (
          <p>The payment only clears once the seller has added their details and a bank account there.</p>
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
