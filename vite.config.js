import { defineConfig } from "vite-plus";
export default defineConfig({
  fmt: {
    printWidth: 80,
    ignorePatterns: [
      "tmp/**",
      "**/*.md",
      ".github/**",
      "**/*.jsonc",
      "**/*.json",
      "**/*.yaml",
      "ui/*.html",
      "templates/**",
      "**/licenses/**",
      "examples/**",
    ],
  },
  lint: {
    ignorePatterns: ["tmp/**", "templates/**", "examples/**"],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error",
    },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    options: { typeAware: true, typeCheck: true },
  },
  root: "ui",
  test: {
    root: import.meta.dirname,
    include: ["tests/*.test.mjs"],
    testTimeout: 30000,
  },
  build: { outDir: "../dist/ui", emptyOutDir: true },
});
