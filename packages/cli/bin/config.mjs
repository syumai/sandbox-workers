// Shared by the npm initializer and the standalone source templates.
export const packageManager = "pnpm@12.31.0";
export const tools = {
  cf: "1.4.0",
  "@cloudflare/vite-plugin": "2.2.3",
  vite: "8.4.6",
};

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

export function viteConfig(standalone = false, multi = false) {
  return `import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
${
  standalone
    ? `import { execFileSync } from "node:child_process";

// cf build also runs directly on Cloudflare, without package scripts.
execFileSync(process.execPath, ["build.mjs"], { stdio: "inherit" });
`
    : ""
}
export default defineConfig({
  plugins: [cloudflare({ inspectorPort: false${multi ? ", types: { generate: false }" : ""} })],
  publicDir: false,
});
`;
}

export const pnpmConfig = `allowBuilds:
  workerd: true
`;
