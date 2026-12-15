// Local Postgres without Docker. Data lives in .data/pg; stop with Ctrl+C.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const port = Number(process.env.PGPORT ?? 54329);
const dir = process.env.PGDATA_DIR ?? ".data/pg";
const fresh = !existsSync(dir);

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "handover",
  password: "handover",
  port,
  persistent: true,
  onLog: () => {},
});

if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("handover");
await pg.createDatabase("handover_test").catch(() => {});

console.log(`postgres ready on ${port}`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
