import { bindings, defineConfig, exports } from "cf/config";

const name = "sandbox-custom-runtime-fixture";
export default defineConfig({
  worker: {
    name,
    compatibilityDate: "2026-09-04",
    entrypoint: "./worker.ts",
    workersDev: false,
    previewUrls: false,
    env: {
      CALC: bindings.worker({
        worker: "sandbox-custom-runtime-fixture-engine",
      }),
      Sandbox: bindings.durableObject({ worker: name, exportName: "Sandbox" }),
    },
    exports: { Sandbox: exports.durableObject({ storage: "sqlite" }) },
  },
});
