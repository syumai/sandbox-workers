import { bindings, defineConfig } from "cf/config";
export default defineConfig({
  worker: {
    name: "sandbox-dynamic-fixture",
    compatibilityDate: "2026-11-01",
    entrypoint: "./worker.ts",
    workersDev: false,
    previewUrls: false,
    env: { LOADER: bindings.workerLoader() },
  },
});
