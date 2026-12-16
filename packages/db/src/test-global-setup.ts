import type { TestProject } from "vitest/node";
import { startTestDatabase } from "./testing";

declare module "vitest" {
  export interface ProvidedContext {
    appUrl: string;
    migratorUrl: string;
  }
}

/** One Postgres per test run, migrated once as migrator. */
export default async function setup(project: TestProject) {
  const database = await startTestDatabase();
  project.provide("appUrl", database.appUrl);
  project.provide("migratorUrl", database.migratorUrl);
  return database.stop;
}
