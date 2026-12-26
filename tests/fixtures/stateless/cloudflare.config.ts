import { bindings, defineConfig } from "cf/config";

const name = "sandbox-stateless-fixture";
export default defineConfig({
  worker: {
    name,
    compatibilityDate: "2026-09-04",
    entrypoint: "./worker.ts",
    workersDev: false,
    previewUrls: false,
    env: {
      SANDBOX_SERVICE: bindings.worker({
        worker: "sandbox-stateless-fixture-engine",
      }),
    },
  },
});
