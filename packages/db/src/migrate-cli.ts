import { runMigrations } from "./migrate";

const url = process.env.DATABASE_URL;
if (!url) {
  process.stderr.write("DATABASE_URL is not set.\n");
  process.exit(1);
}
await runMigrations(url);
process.stdout.write("migrations applied\n");
