// Repo-wide rules shared by every ESLint config. Kept free of plugin objects so
// the Next config (which brings its own typescript-eslint instance) can reuse it.

/** Imports every package is forbidden from making. TDD: packages never import from apps/. */
export const appImportPatterns = [
  { group: ["@assay/web", "@assay/web/*", "@assay/worker", "@assay/worker/*"], message: "Packages never import from apps/." },
  { group: ["**/apps/**"], message: "Packages never import from apps/." },
];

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
