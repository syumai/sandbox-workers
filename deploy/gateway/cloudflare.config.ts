import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "sandbox-workers",
    compatibilityDate: "2026-09-04",
    entrypoint: "../../src/index.ts",
    workersDev: false,
    previewUrls: false,
    assets: {
      runWorkerFirst: ["/execute", "/languages", "/languages/*"],
    },
    domains: ["sandbox-workers.syumai.dev"],
    env: {
      SANDBOX_IDLE_TTL_MS: bindings.text("3600000"),
      SANDBOX_FILE_API: bindings.text("disabled"),
      JAVASCRIPT: bindings.worker({
        worker: "sandbox-engine-javascript",
      }),
      PYTHON: bindings.worker({
        worker: "sandbox-engine-python",
      }),
      PERL: bindings.worker({
        worker: "sandbox-engine-perl",
      }),
      PHP: bindings.worker({ worker: "sandbox-engine-php" }),
      RUBY: bindings.worker({
        worker: "sandbox-engine-ruby",
      }),
      Sandbox: bindings.durableObject({
        worker: "sandbox-workers",
        exportName: "Sandbox",
      }),
      ASSETS: bindings.assets(),
    },
    exports: {
      Sandbox: exports.durableObject({
        storage: "sqlite",
      }),
    },
  },
});
