import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { appImportPatterns, dbClientPattern, sharedRules } from "./rules.js";

const hexColour = "/#[0-9a-fA-F]{3,8}\\b/";

/** Flat config for apps/web: Next's rules plus the repo's own. */
export default [
  { ignores: [".next/**", "out/**", "build/**", "next-env.d.ts"] },
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      ...sharedRules,
      "no-restricted-imports": [
        "error",
        { patterns: [...appImportPatterns.filter((p) => !p.group.includes("**/apps/**")), dbClientPattern] },
      ],
      // AGENTS.md: no hex colours in app code; use packages/ui tokens.
      "no-restricted-syntax": [
        ...sharedRules["no-restricted-syntax"],
        {
          selector: `Literal[value=${hexColour}]`,
          message: "No hex colours in app code. Use a token from packages/ui (bg-surface, text-ink, ...).",
        },
        {
          selector: `TemplateElement[value.raw=${hexColour}]`,
          message: "No hex colours in app code. Use a token from packages/ui (bg-surface, text-ink, ...).",
        },
      ],
    },
  },
];
