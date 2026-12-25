import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";

/**
 * The repository only had `tsc --noEmit` as "lint", so style, unused code and
 * hook-dependency mistakes were invisible (and eleven `eslint-disable` comments
 * referred to a linter that never ran). Rules are reported as warnings so the
 * gate can be introduced without a mass rewrite; CI fails on errors only.
 */
export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "mobile/**",
      "supabase/functions/**", // Deno runtime, typed separately
      "scripts/**",
      "branding/**",
      "public/**", // service worker: worker globals, not a module
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.{ts,mjs}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-hooks/exhaustive-deps": "warn",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-console": ["warn", { allow: ["warn", "error", "info"] }],
    },
  },
  {
    // `tests/db/migrate.mjs` contains a deliberately over-escaped SQL regexp
    // (`'\s+'` inside a JS string) that predates this linter; changing it would
    // alter the captured schema fingerprints, so it is allowed here instead.
    files: ["tests/db/migrate.mjs"],
    rules: { "no-useless-escape": "off" },
  },
  {
    files: ["tests/**/*.mjs", "tests/**/*.ts"],
    rules: {
      "no-console": "off",
      // Test doubles intentionally bend types; the product code stays strict.
      "@typescript-eslint/no-explicit-any": "off",
    },
  }
);
