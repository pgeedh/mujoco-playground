import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["**/dist/**"] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.browser, ...globals.node, __MUJOCO_WASM__: "readonly", __SCENE_PACKS__: "readonly", demo: "readonly" } },
    rules: { "no-unused-vars": ["error", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }], "no-empty": ["error", { allowEmptyCatch: true }] } },
];
