import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { AuthCard } from "../AuthCard";
import { SignUpForm } from "../forms";

export const metadata = { title: "Create an account" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/account");
  return (
    <AuthCard kicker="Join Handover" title="Create an account" foot={<span>Have an account? <Link href="/login">Sign in</Link></span>}>
      <SignUpForm />
    </AuthCard>
  );
}
