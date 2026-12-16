import { runMigrations } from "./migrate";

const url = process.env.MIGRATOR_DATABASE_URL;
if (!url) {
  process.stderr.write("MIGRATOR_DATABASE_URL is not set (connect as the migrator role).\n");
  process.exit(1);
}
await runMigrations(url);
process.stdout.write("migrations applied\n");
