// Repo-wide rules shared by every ESLint config. Kept free of plugin objects so
// the Next config (which brings its own typescript-eslint instance) can reuse it.

/** Imports every package is forbidden from making. TDD: packages never import from apps/. */
export const appImportPatterns = [
  { group: ["@assay/web", "@assay/web/*", "@assay/worker", "@assay/worker/*"], message: "Packages never import from apps/." },
  { group: ["**/apps/**"], message: "Packages never import from apps/." },
];

/** TDD: app code reaches tenant data only through withTenant(). packages/db imports its client relatively. */
export const dbClientPattern = { group: ["@assay/db/client"], message: "Use withTenant() from @assay/db" };

export const sharedRules = {
  "@typescript-eslint/no-explicit-any": "error",
  "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
  "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
  "no-restricted-syntax": [
    "error",
    {
      selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
      message: "Evidence is rendered as text. dangerouslySetInnerHTML is banned (TDD: XSS controls).",
    },
  ],
};
