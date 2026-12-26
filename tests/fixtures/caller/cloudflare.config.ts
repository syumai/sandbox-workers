import { bindings, defineConfig, exports } from "cf/config";

const name = "sandbox-caller-fixture";
export default defineConfig({
  worker: {
    name,
    compatibilityDate: "2026-09-04",
    entrypoint: "./worker.ts",
    workersDev: false,
    previewUrls: false,
    env: {
      JAVASCRIPT: bindings.worker({ worker: "sandbox-engine-javascript" }),
      PYTHON: bindings.worker({ worker: "sandbox-engine-python" }),
      Sandbox: bindings.durableObject({ worker: name, exportName: "Sandbox" }),
    },
    exports: { Sandbox: exports.durableObject({ storage: "sqlite" }) },
  },
});
