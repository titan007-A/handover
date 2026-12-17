import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { safeNext } from "@/lib/http";
import { AuthCard } from "../AuthCard";
import { SignUpForm } from "../forms";

export const metadata = { title: "Create an account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await currentUser()) redirect(safeNext(next));
  const signIn = next ? `/login?next=${encodeURIComponent(safeNext(next))}` : "/login";
  return (
    <AuthCard kicker="Join Handover" title="Create an account" foot={<span>Have an account? <Link href={signIn}>Sign in</Link></span>}>
      <SignUpForm next={safeNext(next)} />
    </AuthCard>
  );
}
