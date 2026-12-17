import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  VAULT_KEY: z.string().refine((v) => Buffer.from(v, "base64").length === 32, "VAULT_KEY must be 32 bytes, base64"),
  CRON_SECRET: z.string().min(16),
  PAYMENTS_MODE: z.enum(["sandbox", "live"]).default("sandbox"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  ESCROW_EMAIL: z.string().email().optional(),
  ESCROW_API_KEY: z.string().optional(),
  ESCROW_API_URL: z.string().url().optional(),
  BROKER_NAME: z.string().default("Handover"),
  STUDIO_URL: z.string().url().optional(),
  STUDIO_USER: z.string().optional(),
  STUDIO_PASSWORD: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().default("Handover <no-reply@example.com>"),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  SUPPORT_EMAIL: z.string().email().optional(),
  YOUTUBE_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

// Read lazily so `next build` does not need every secret, but fail loudly on first use.
export function env(): Env {
  if (cached) return cached;
  const blank = Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v]));
  const parsed = schema.safeParse(blank);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${fields}`);
  }
  cached = parsed.data;
  return cached;
}

export const isSandbox = () => process.env.PAYMENTS_MODE !== "live";
