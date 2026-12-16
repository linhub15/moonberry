import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

const config = defineConfig({
  fmt: {
    ignorePatterns: ["dist", "drizzle/meta", "src/route_tree.gen.ts", ".delta"],
    sortImports: true,
    sortTailwindcss: { stylesheet: "./src/styles.css" },
  },
  lint: {
    ignorePatterns: ["src/route_tree.gen.ts", ".delta/**"],
    options: { typeAware: true, typeCheck: true },
    plugins: ["typescript", "unicorn", "oxc", "react", "import", "jsx-a11y", "vitest"],
    jsPlugins: ["./lint/moonberry.js", "eslint-plugin-better-tailwindcss"],
    settings: {
      "better-tailwindcss": { entryPoint: "./src/styles.css", detectComponentClasses: true },
    },
    overrides: [
      {
        files: ["src/**/*", "public/**/*"],
        rules: { "moonberry/no-comments": "error" },
      },
      {
        files: ["src/routes/login.tsx"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [
                {
                  name: "#/components/family",
                  message:
                    "Use #/lib/family-client to keep journal UI and time zone data out of login.",
                },
              ],
            },
          ],
        },
      },
      { files: ["src/components/family.tsx"], rules: { "jsx-a11y/no-autofocus": "off" } },
    ],
    categories: { correctness: "error" },
    rules: {
      "better-tailwindcss/no-duplicate-classes": "error",
      "better-tailwindcss/no-conflicting-classes": "error",
      "better-tailwindcss/no-unknown-classes": "error",
      "better-tailwindcss/no-deprecated-classes": "error",
      "better-tailwindcss/no-concatenated-classes": "error",
      "better-tailwindcss/enforce-canonical-classes": "error",
      "better-tailwindcss/enforce-consistent-class-order": "error",
      "react/unsupported-syntax": "error",
      "typescript/no-deprecated": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/only-throw-error": "error",
      "typescript/switch-exhaustiveness-check": "error",
      "typescript/consistent-type-imports": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-floating-promises": "error",
      "typescript/no-misused-promises": "error",
      "import/no-cycle": "error",
      "no-duplicate-imports": "error",
      "prefer-const": "error",
      "no-var": "error",
      "no-throw-literal": "error",
      "react/react-in-jsx-scope": "off",
      "react/rules-of-hooks": "error",
      "react/exhaustive-deps": "error",
      "react/no-array-index-key": "error",
      "react/no-unknown-property": "error",
      "react/no-danger": "error",
      "react/jsx-no-target-blank": "error",
      "react/jsx-no-script-url": "error",
      "react/no-deriving-state-in-effects": "error",
      "react/jsx-no-constructed-context-values": "error",
      "react/no-object-type-as-default-prop": "error",
      "react/jsx-no-useless-fragment": "error",
      "react/no-unstable-nested-components": "error",
      "react/set-state-in-effect": "error",
      "jsx-a11y/label-has-associated-control": [
        "error",
        { assert: "either", controlComponents: ["Input", "Dropdown"] },
      ],
      "jsx-a11y/prefer-tag-over-role": "off",
      "vitest/require-mock-type-parameters": "off",
      "vitest/no-focused-tests": "error",
      "vitest/no-disabled-tests": "error",
      "no-debugger": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    devtools(),
    tailwindcss(),
    tanstackStart({
      router: {
        generatedRouteTree: "./route_tree.gen.ts",
      },
    }),
    viteReact({
      compiler: { target: "19", reportDiagnostics: true, panicThreshold: "all_errors" },
    }),
  ],
});

export default config;
