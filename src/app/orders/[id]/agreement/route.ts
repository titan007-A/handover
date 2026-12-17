import { currentUser } from "@/lib/auth/session";
import { agreementFor, agreementOrder } from "@/lib/escrow/agreement";
import { agreementPdf } from "@/lib/escrow/agreement-pdf";

// The copy names both people and the account, so it opens only after the buyer has paid.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const admin = user?.role === "admin";
  const order = user && (await agreementOrder(id, user.id, admin));
  const row = order && (order.fundedAt || admin) ? await agreementFor(order.id) : null;
  if (!row?.buyerSignature || !row.sellerSignature) return new Response("Not found", { status: 404 });
  return new Response(await agreementPdf(row), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="handover-${id}-agreement.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
