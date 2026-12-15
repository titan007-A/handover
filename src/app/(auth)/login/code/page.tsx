import { redirect } from "next/navigation";
import { Button } from "@/components/ui";
import { currentSession } from "@/lib/auth/session";
import { safeNext } from "@/lib/http";
import { signOut } from "../../actions";
import { AuthCard } from "../../AuthCard";
import { CodeForm } from "../../forms";

export const metadata = { title: "Two-step login" };

export default async function CodePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const session = await currentSession();
  if (!session) redirect("/login");
  if (!session.needsSecondFactor) redirect(next);
  return (
    <AuthCard
      kicker="One more step"
      title="Enter your code"
      foot={
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="small">Use another account</Button>
        </form>
      }
    >
      <p>Open your authenticator app and enter the code for Handover.</p>
      <CodeForm next={next} />
    </AuthCard>
  );
}
