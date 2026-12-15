import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Client = ReturnType<typeof postgres>;

// Dev reloads re-run this module; keep one pool per process. postgres() does not connect
// until the first query, so importing this during `next build` is harmless.
const holder = globalThis as unknown as { pg?: Client };

const client =
  holder.pg ??
  postgres(process.env.DATABASE_URL ?? "", {
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    // serverless instances freeze between requests; let idle connections go
    idle_timeout: 20,
    prepare: false,
    onnotice: () => {},
  });
if (process.env.NODE_ENV !== "production") holder.pg = client;

export const db = drizzle({ client, schema });
export const pg = client;

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;
