// Shared by the npm initializer and the standalone source templates.
export const packageManager = "pnpm@12.31.0";
export const tools = { cf: "1.4.0", wrangler: "4.177.0" };

export function cloudflareConfig(language, contexts, standalone = false) {
  return `import { ${contexts ? "bindings, defineConfig, exports" : "defineConfig"} } from "cf/config";

const name = "sandbox-${language}";

export default defineConfig({
  worker: {
    name,
    entrypoint: "${standalone ? "runtime/worker.js" : "./" + language + ".js"}",
    compatibilityDate: "2026-09-04",
    workersDev: false,
    previewUrls: false,
${standalone ? "    limits: { cpuMs: 2000 },\n" : ""}${
    contexts
      ? `    env: {
      INTERPRETER: bindings.durableObject({ worker: name, exportName: "Interpreter" }),
    },
    exports: {
      Interpreter: exports.durableObject({ storage: "sqlite" }),
    },
`
      : ""
  }  },
});
`;
}

export function wranglerConfig(standalone = false) {
  return `import { defineWranglerConfig } from "wrangler/experimental-config";

export default defineWranglerConfig({
${standalone ? '  build: { command: "node build.mjs" },\n' : ""}  rules: [{ type: "Data", globs: ["**/*.bin"], fallthrough: true }],
});
`;
}

export const pnpmConfig = `allowBuilds:
  esbuild: true
  workerd: true
`;
