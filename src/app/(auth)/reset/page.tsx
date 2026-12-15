import { AuthCard } from "../AuthCard";
import { ResetForm } from "../forms";

export const metadata = { title: "Set a new password", robots: { index: false } };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return (
    <AuthCard kicker="Account" title="Set a new password">
      <ResetForm token={token} />
    </AuthCard>
  );
}
