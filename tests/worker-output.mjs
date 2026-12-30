import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Inspect what cf actually built, including the binary modules.
export async function checkWorker(directory, language, contexts = true) {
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
  if (
    language === "python" ||
    language === "perl" ||
    (language === "ruby" && contexts)
  )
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

// Dry runs skip Vite's dev dependency optimizer. Exercise the installed
// runtime in a separate process, resolving Vite from the generated project.
export function checkDevWorker(directory, language) {
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `
    import assert from "node:assert/strict";
    import { createServer } from "vite";
    const server = await createServer({ mode: process.argv[1], server: { host: "127.0.0.1", port: 0 } });
    try {
      await server.listen();
      const res = await fetch(new URL("/execute", server.resolvedUrls.local[0]), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "6 * 7" }),
      });
      assert.equal(res.status, 200);
      const result = await res.json();
      assert.equal(result.language, process.argv[1]);
      assert.deepEqual(result.results, [{ text: "42" }]);
    } finally {
      await server.close();
    }
  `,
      language,
    ],
    { cwd: directory, timeout: 90000, stdio: "pipe" },
  );
}
