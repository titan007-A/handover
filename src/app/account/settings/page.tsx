import { desc, eq } from "drizzle-orm";
import Image from "next/image";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { Button, Panel } from "@/components/ui";
import { currentSession, requireUser } from "@/lib/auth/session";
import { pendingSecret, setupData } from "@/lib/auth/totp";
import { COUNTRIES } from "@/lib/listings/countries";
import { beginTwoFactor } from "./actions";
import { DisableTwoFactor, EnableTwoFactor, PasswordForm, ProfileForm, SignOutOthers } from "./forms";
import s from "../account.module.css";

export const metadata = { title: "Settings" };

function device(ua: string | null) {
  if (!ua) return "Unknown device";
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "browser";
  return `${browser} on ${os}`;
}

export default async function SettingsPage() {
  const user = await requireUser("/account/settings");
  const session = await currentSession();
  const [row] = await db.select().from(users).where(eq(users.id, user.id));
  const devices = await db.select().from(sessions).where(eq(sessions.userId, user.id)).orderBy(desc(sessions.lastSeenAt)).limit(20);
  const secret = user.totpEnabled ? null : await pendingSecret(user.id);
  const setup = secret ? await setupData(secret, user.email) : null;

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Settings</h1>
      </div>
      <div className={s.split}>
        <Panel title="Profile">
          <ProfileForm
            profile={{ displayName: row?.displayName ?? "", bio: row?.bio ?? "", country: row?.country ?? "" }}
            countries={Object.entries(COUNTRIES)}
          />
        </Panel>
        <div className={s.stack}>
          <Panel title="Password">
            <PasswordForm />
          </Panel>
          <Panel title="Two-step login">
            {user.totpEnabled ? (
              <div className={s.section}>
                <p>On. You need a code from your authenticator app each time you sign in.</p>
                <DisableTwoFactor />
              </div>
            ) : setup ? (
              <div className={s.section}>
                <p>Scan this with Google Authenticator, 1Password, Authy or any TOTP app, then enter the code it shows.</p>
                <Image src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} unoptimized className={s.qr} />
                <details>
                  <summary className="muted">Can&apos;t scan? Enter the key by hand</summary>
                  <code className={s.key}>{secret!.match(/.{1,4}/g)!.join(" ")}</code>
                </details>
                <EnableTwoFactor />
              </div>
            ) : (
              <form action={beginTwoFactor} className={s.section}>
                <p>Protect your wallet and deals with a code from your phone at every sign-in.</p>
                <Button type="submit" variant="primary">Set up two-step login</Button>
              </form>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Signed-in devices">
        <div className={`${s.rows} ${s.flat}`}>
          {devices.map((d) => (
            <div key={d.id} className={s.row}>
              <div>
                <span className={s.rowTitle}>{device(d.userAgent)}</span>
                <div className={s.rowMeta}>
                  {d.id === session?.id && <span className="mono">This device</span>}
                  <span>Signed in {d.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        {devices.length > 1 && <SignOutOthers />}
      </Panel>
    </div>
  );
}
