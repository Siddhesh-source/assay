import { join } from "node:path";

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3419);
export const BASE_URL = `http://localhost:${E2E_PORT}`;
export const OUTBOX_DIR = join(import.meta.dirname, "..", ".outbox", "e2e");
