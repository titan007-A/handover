import Link from "next/link";
import { AuthCard } from "../AuthCard";
import { ForgotForm } from "../forms";

export const metadata = { title: "Reset your password" };

export default function ForgotPage() {
  return (
    <AuthCard kicker="Account" title="Reset your password" foot={<Link href="/login">Back to sign in</Link>}>
      <p>Enter the email you signed up with and we will send you a link to set a new password.</p>
      <ForgotForm />
    </AuthCard>
  );
}
