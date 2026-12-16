import { customType } from "drizzle-orm/pg-core";

/** Raw bytes (hashes, wrapped secrets). Drizzle 0.45 has no bytea builder. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
