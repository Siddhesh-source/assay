import { ROLES } from "@assay/auth";
import { z } from "zod";

export const roleInput = z.enum(ROLES);
/** ISO 8601 with offset → Date; null clears it. */
export const isoDateInput = z.iso
  .datetime({ offset: true })
  .transform((s) => new Date(s))
  .nullish();
export const uuidParam = z.uuid();
/** Connecting a system from the guided setup comes back there afterwards. */
export const ConnectFrom = z.object({ from: z.enum(["setup"]).optional() });
