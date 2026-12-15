import { hash, verify } from "@node-rs/argon2";

// OWASP minimum for argon2id: 19 MiB, 2 passes.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, OPTIONS);

// Used when the email is unknown, so a miss takes as long as a wrong password.
let dummy: Promise<string> | undefined;

export async function checkPassword(stored: string | null, password: string) {
  dummy ??= hash("no account has this password", OPTIONS);
  try {
    const ok = await verify(stored ?? (await dummy), password);
    return ok && stored !== null;
  } catch {
    return false;
  }
}

export function passwordProblem(password: string, email?: string) {
  if (password.length < 10) return "Use at least 10 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  if (email && password.toLowerCase().includes(email.split("@")[0]!.toLowerCase())) {
    return "Don't use your email name in the password.";
  }
  if (/^(.)\1+$/.test(password) || /^(0123456789|1234567890|password)/i.test(password)) {
    return "That password is too easy to guess.";
  }
  return null;
}
