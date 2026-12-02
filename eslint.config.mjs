import eslint from "@eslint/js";
import { plugin as shadcn } from "@shadcn/lint";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import policy from "./design-system.lint.json" with { type: "json" };
import noUnknownCssVars from "./rules/no-unknown-css-vars.mjs";

// Next 16.3 already registers @typescript-eslint for ts/tsx.
// Re-adding typescript-eslint/base throws "Cannot redefine plugin".
// Scope the remaining recommended objects to those files so the
// plugin is present and .mjs/.js files do not get TS-only rules.
const tsRecommended = tseslint.configs.recommended
  .filter((config) => config.name !== "typescript-eslint/base")
  .map((config) => ({
    ...config,
    files: config.files ?? ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"],
  }));

const eslintConfig = defineConfig([
  ...nextVitals,
  eslint.configs.recommended,
  {
    // Next's TypeScript parser/plugin entries cover ts/tsx. Declarations for
    // ES module scripts use d.mts and need the same plugin explicitly.
    files: ["**/*.mts", "**/*.cts"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
  },
  ...tsRecommended,
  prettier,
  globalIgnores([
    "node_modules/**",
    ".next/**",
    ".next-e2e/**",
    ".next-agent/**",
    ".next-worktree/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".source/**",
    "rules/**/*.test.mjs",
  ]),
  {
    plugins: {
      local: {
        rules: {
          "no-unknown-css-vars": noUnknownCssVars,
        },
      },
      shadcn,
    },
    // design-system.lint.json is mirrored from ui-library. Its overrides for
    // ui-library app paths match nothing here. `ui` lists only the component
    // folders the starter ships.
    settings: {
      shadcn: {
        ui: ["@/components/ui", "@/components/app-components"],
        mergeFunctions: ["withClass", "withClassGeneral"],
        note: "Do not add a second class for a property the component already owns.",
      },
    },
    rules: {
      "prefer-const": "error",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
      "local/no-unknown-css-vars": "warn",
      ...policy.rules,
    },
  },
  ...policy.overrides,
  {
    // The Verifran shell and before and after pages copy the live page's
    // markup, so their elements carry its inline Tailwind classes.
    files: ["app/(verifran)/before/**", "app/(verifran)/after/**"],
    rules: {
      "shadcn/no-restyle": "off",
      "shadcn/no-arbitrary-values": "off",
      "shadcn/no-raw-colors": "off",
    },
  },
]);

export default eslintConfig;
