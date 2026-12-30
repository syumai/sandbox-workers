import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "sandbox-engines-docs",
    compatibilityDate: "2026-09-04",
    workersDev: false,
    previewUrls: false,
    domains: ["sandbox-engines.syumai.dev"],
  },
});
