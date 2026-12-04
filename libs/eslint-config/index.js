// Shared ESLint flat config: recommended JavaScript + TypeScript rules only.
// Kept deliberately simple (no type-aware rules) so lint stays fast and pure JavaScript.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * @param {{ env?: "node" | "browser" | ("node" | "browser")[], ignores?: string[] }} [options]
 * @returns {import("eslint").Linter.Config[]}
 */
export function createConfig({ env = "node", ignores = [] } = {}) {
  const envs = Array.isArray(env) ? env : [env];
  const envGlobals = Object.assign({}, ...envs.map((name) => globals[name]));

  return defineConfig(
    {
      ignores: [
        "**/node_modules/**",
        "**/dist/**",
        "**/build/**",
        "**/out/**",
        "**/coverage/**",
        "**/.next/**",
        ...ignores,
      ],
    },
    js.configs.recommended,
    tseslint.configs.recommended,
    {
      languageOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        globals: envGlobals,
      },
    },
    {
      files: ["**/*.cjs"],
      languageOptions: { sourceType: "commonjs" },
    },
  );
}

export default createConfig();
