import { bindings, defineConfig, exports } from "cf/config";

export function engine(
  language: "javascript" | "python" | "perl" | "ruby" | "php",
) {
  const name = `sandbox-engine-${language}`;
  const entry = language === "javascript" ? "index" : language;
  const worker = {
    name,
    entrypoint: `../../engine/${entry}.ts`,
    compatibilityDate: "2026-09-04",
    workersDev: false,
    previewUrls: false,
    limits: { cpuMs: 2000 },
  } as const;

  return defineConfig({
    worker: {
      ...worker,
      env: {
        INTERPRETER_IDLE_TTL_MS: bindings.text("3600000"),
        INTERPRETER: bindings.durableObject({
          worker: name,
          exportName: "Interpreter",
        }),
      },
      exports: {
        // Preserve both historical names from the v1 → v2 → v3 migrations.
        ...(language === "php" || language === "ruby"
          ? {}
          : {
              SandboxSession: exports.durableObject({
                state: "renamed",
                renamedTo: "Interpreter",
              }),
              Sandbox: exports.durableObject({
                state: "renamed",
                renamedTo: "Interpreter",
              }),
            }),
        Interpreter: { type: "durable-object", storage: "sqlite" },
      },
    },
  });
}
