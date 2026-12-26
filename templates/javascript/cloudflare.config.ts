import { bindings, defineConfig, exports } from "cf/config";

const name = "sandbox-javascript";

export default defineConfig({
  worker: {
    name,
    entrypoint: "runtime/worker.js",
    compatibilityDate: "2026-09-04",
    workersDev: false,
    previewUrls: false,
    limits: { cpuMs: 2000 },
    env: {
      INTERPRETER: bindings.durableObject({ worker: name, exportName: "Interpreter" }),
    },
    exports: {
      Interpreter: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
