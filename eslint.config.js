import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import globals from "globals";

// Globals the Herdr runtime hands to every mod; declared in gpui-kit.d.ts.
const HERDR_GLOBALS = {
  console: "readonly",
  fetch: "readonly",
  localStorage: "readonly",
  process: "readonly",
  sessionStorage: "readonly",
  window: "readonly",
};

export default defineConfig(
  js.configs.recommended,
  {
    rules: {
      // Mods strip ANSI escapes and control characters from terminal titles on purpose.
      "no-control-regex": "off",
      // `catch {}` means "keep the previous value" throughout the shipped mods.
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  {
    files: ["plugins/**/*.js"],
    languageOptions: {
      sourceType: "module",
      globals: { ...globals.es2022, ...HERDR_GLOBALS },
    },
  },
  {
    // Node's globals for the tests and for this file.
    files: ["tests/**/*.mjs", "eslint.config.js"],
    languageOptions: {
      sourceType: "module",
      globals: { ...globals.es2022, ...globals.node },
    },
  },
  // Last, so that it turns off whatever in the configs above would fight Prettier.
  eslintConfigPrettier,
);
