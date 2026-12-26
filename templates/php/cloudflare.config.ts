import { defineConfig } from "cf/config";

const name = "sandbox-php";

export default defineConfig({
  worker: {
    name,
    entrypoint: "runtime/worker.js",
    compatibilityDate: "2026-09-04",
    workersDev: false,
    previewUrls: false,
    limits: { cpuMs: 2000 },
  },
});
