import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { appImportPatterns, dbClientPattern, sharedRules } from "./rules.js";

/**
 * Base flat config for TypeScript packages and the worker.
 * @param {{ restrictedImports?: Array<{ group: string[]; message: string }> }} [options]
 */
export function base(options = {}) {
  return tseslint.config(
    { ignores: ["dist/**", "coverage/**", ".turbo/**", "node_modules/**"] },
    js.configs.recommended,
    ...tseslint.configs.strict,
    {
      languageOptions: { globals: { ...globals.node } },
      rules: {
        ...sharedRules,
        "no-restricted-imports": [
          "error",
          { patterns: [...appImportPatterns, dbClientPattern, ...(options.restrictedImports ?? [])] },
        ],
      },
    },
  );
}

export default base();
