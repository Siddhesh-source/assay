import { checkSlugAvailability } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../lib/api/define-route";
import { getGlobalDb } from "../../../../../lib/server/auth";

export const GET = defineRoute(
  { input: z.object({ slug: z.string().max(100) }), roles: "signed-in" },
  async ({ input }) => checkSlugAvailability(getGlobalDb(), input.slug),
);
