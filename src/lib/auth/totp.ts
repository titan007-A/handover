import { cookies } from "next/headers";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import { seal, unseal } from "@/lib/crypto";
import { hit } from "@/lib/rate-limit";

const totp = (secret: string, label = "") => new TOTP({ issuer: "Handover", label, algorithm: "SHA1", digits: 6, period: 30, secret });

export function newSecret() {
  return new Secret({ size: 20 }).base32;
}

export async function setupData(secret: string, email: string) {
  const uri = totp(secret, email).toString();
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, color: { dark: "#0e0e10", light: "#ffffff" } });
  return { uri, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` };
}

export const sealSecret = (secret: string, userId: string) => seal(secret, `totp:${userId}`);
export const openSecret = (sealed: string, userId: string) => unseal(sealed, `totp:${userId}`);

// Accepts the current code and one step either side. A code works only once.
export async function checkCode(secret: string, userId: string, code: string) {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const delta = totp(secret).validate({ token: clean, window: 1 });
  if (delta === null) return false;
  const fresh = await hit(`totp-used:${userId}:${clean}`, { limit: 1, windowSec: 120 });
  return fresh.ok;
}

// During setup the new secret waits in a short-lived sealed cookie until the user's app proves it has it.
const PENDING = "hv-totp";
const PATH = "/account/settings";

export async function holdSecret(secret: string, userId: string) {
  (await cookies()).set(PENDING, seal(secret, `totp-setup:${userId}`), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: PATH,
    maxAge: 600,
  });
}

export async function pendingSecret(userId: string) {
  const value = (await cookies()).get(PENDING)?.value;
  if (!value) return null;
  try {
    return unseal(value, `totp-setup:${userId}`);
  } catch {
    return null;
  }
}

export async function dropSecret() {
  (await cookies()).delete({ name: PENDING, path: PATH });
}
