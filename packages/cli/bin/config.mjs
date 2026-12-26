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

export function viteConfig(runtimes = []) {
  const multi = runtimes.length > 1;
  const prepare = runtimes.length
    ? ""
    : `import { execFileSync } from "node:child_process";

// cf build also runs directly on Cloudflare, without package scripts.
execFileSync(process.execPath, ["build.mjs"], { stdio: "inherit" });
`;
  const packages = runtimes.map((r) => "@sandbox-workers/" + r);
  const optimize = runtimes.length
    ? `  // Let the Worker environment load Wasm and binary modules directly.
  environments: {
    ssr: { optimizeDeps: { exclude: ${JSON.stringify(packages)} } },
  },
`
    : "";
  // Each simultaneous dev server needs its own Vite cache and local SQLite files.
  const isolation = multi
    ? `  cacheDir: "node_modules/.vite/" + mode,
`
    : "";
  const options = multi
    ? `
    inspectorPort: false,
    persistState: { path: ".cloudflare/state/" + mode },
    types: { generate: false },
  `
    : " inspectorPort: false ";
  return `import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
${prepare}
export default defineConfig(${multi ? "({ mode }) => (" : ""}{
${isolation}${optimize}  plugins: [cloudflare({${options}})],
  publicDir: false,
}${multi ? ")" : ""});
`;
}

export const pnpmConfig = `allowBuilds:
  workerd: true
`;
