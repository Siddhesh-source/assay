import { base } from "@assay/config/eslint/base";

// TDD: packages/connectors must not import packages/ai. Model code never touches raw credentials.
export default base({
  restrictedImports: [
    { group: ["@assay/ai", "@assay/ai/*"], message: "connectors must not import packages/ai: model code never touches raw credentials." },
  ],
});
