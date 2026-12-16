import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import { base } from "./base.js";

/** Flat config for React libraries (packages/ui). */
export function react(options = {}) {
  return [
    ...base(options),
    reactHooks.configs.flat["recommended-latest"],
    { languageOptions: { globals: { ...globals.browser } } },
  ];
}

export default react();
