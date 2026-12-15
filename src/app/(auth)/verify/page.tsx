import { AuthCard } from "../AuthCard";
import { ConfirmEmailForm } from "../forms";

export const metadata = { title: "Confirm your email", robots: { index: false } };

// Confirming needs a button press: mail scanners open links, and a GET must not change anything.
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return (
    <AuthCard kicker="Account" title="Confirm your email">
      <ConfirmEmailForm token={token} />
    </AuthCard>
  );
}
