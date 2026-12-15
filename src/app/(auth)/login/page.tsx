import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { safeNext } from "@/lib/http";
import { AuthCard } from "../AuthCard";
import { SignInForm } from "../forms";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await currentUser()) redirect(safeNext(next));
  return (
    <AuthCard kicker="Welcome back" title="Sign in" foot={<span>New here? <Link href="/signup">Create an account</Link></span>}>
      <SignInForm next={safeNext(next)} />
    </AuthCard>
  );
}
