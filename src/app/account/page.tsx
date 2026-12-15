import { Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { ResendButton } from "./ResendButton";

export const metadata = { title: "Your account" };

export default async function AccountPage() {
  const user = await requireUser("/account");
  return (
    <div className="wrap" style={{ padding: "32px 0", display: "grid", gap: 16 }}>
      <h1>Hi, {user.displayName ?? user.username}</h1>
      {!user.emailVerified && (
        <Notice tone="info">
          Confirm your email to list accounts or make offers. We sent a link to {user.email}.
          <ResendButton />
        </Notice>
      )}
    </div>
  );
}
