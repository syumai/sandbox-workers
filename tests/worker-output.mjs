import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Inspect what cf actually built, including the binary modules.
export async function checkWorker(
  directory,
  language,
  contexts = language !== "ruby",
) {
  const config = JSON.parse(
    await readFile(
      join(
        directory,
        ".cloudflare/output/v1/workers/default/worker.config.json",
      ),
      "utf8",
    ),
  );
  assert.equal(config.name, "sandbox-" + language);
  assert.equal(config.workersDev, false);
  assert.equal(config.previewUrls, false);
  const modules = Object.values(config.manifest.modules);
  assert.ok(modules.some((m) => m.type === "wasm"));
  if (language === "python" || language === "perl")
    assert.ok(modules.some((m) => m.type === "data"));
  assert.deepEqual(
    config.env?.INTERPRETER,
    contexts
      ? {
          type: "durable-object",
          worker: config.name,
          exportName: "Interpreter",
        }
      : undefined,
  );
  assert.deepEqual(
    config.exports?.Interpreter,
    contexts
      ? {
          type: "durable-object",
          storage: "sqlite",
        }
      : undefined,
  );
  return config;
}
