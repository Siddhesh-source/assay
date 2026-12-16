import { checkSlugAvailability } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../lib/api/define-route";
import { getDb } from "../../../../../lib/server/db";

export const GET = defineRoute(
  { input: z.object({ slug: z.string().max(100) }), roles: "signed-in" },
  async ({ input }) => checkSlugAvailability(getDb(), input.slug),
);
