import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
// never run against the dev database: the tests truncate tables
const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL?.replace(/\/handover(\?|$)/, "/handover_test$1");
if (!url?.includes("test")) throw new Error("Set TEST_DATABASE_URL to a test database");
process.env.DATABASE_URL = url;
process.env.PAYMENTS_MODE = "sandbox";
process.env.RESEND_API_KEY = "";
process.env.ESCROW_EMAIL = "broker@handover.test";
process.env.ESCROW_API_KEY = "test-key";
process.env.STUDIO_URL = "http://studio.test";
process.env.STUDIO_USER = "handover";
process.env.STUDIO_PASSWORD = "studio-password";
