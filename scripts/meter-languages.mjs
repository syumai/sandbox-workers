import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { instrument } from "./instrument.mjs";

// engine-build.json is each session-capable worker.ts's engine identity: the
// sha256 of its own metered dist/engine.wasm, used as `meta.build`/
// `snapshot.build` by the Durable Object (@sandbox-workers/interpreter's server.ts) to decide
// whether a stored snapshot still matches the running engine. Written next
// to worker.ts (packages/workers/<language>/src) rather than dist/ so the plain
// relative `import build from "./engine-build.json"` in worker.ts resolves
// at bundle time (see scripts/build-packages.mjs, which inlines it
// into dist/worker.js like any other JSON import).
async function writeEngineBuild(language) {
  const wasmPath = `packages/workers/${language}/dist/engine.wasm`;
  const bytes = await readFile(wasmPath);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await mkdir(`packages/workers/${language}/src`, { recursive: true });
  await writeFile(
    `packages/workers/${language}/src/engine-build.json`,
    JSON.stringify({ sha256, bytes: bytes.length }) + "\n",
  );
  console.log(
    `Wrote packages/workers/${language}/src/engine-build.json (${sha256.slice(0, 12)}…, ${bytes.length} bytes)`,
  );
}

const args = process.argv.slice(2);
const hashOnly = args.includes("--hash-only");
const languages = args.filter((a) => a !== "--hash-only");

for (const language of languages) {
  if (!["javascript", "python", "perl", "ruby", "php"].includes(language))
    throw new Error("Unsupported runtime: " + language);
  if (hashOnly) {
    // Standalone mode: hash an already-built packages/workers/<language>/dist/engine.wasm
    // without re-running the (multi-minute) instrument() step. Useful when only
    // only interpreter-package/packaging code changed, not the engine itself.
    await stat(`packages/workers/${language}/dist/engine.wasm`).catch(() => {
      throw new Error(
        `packages/workers/${language}/dist/engine.wasm does not exist; run the full build:languages first`,
      );
    });
  } else if (language === "ruby") {
    // syumai/ruby-wasm publishes a metered, memory-capped Worker binary.
    await mkdir("packages/workers/ruby/dist", { recursive: true });
    await copyFile(
      ".cache/languages/ruby.wasm",
      "packages/workers/ruby/dist/engine.wasm",
    );
  } else {
    console.log("Instrumenting", language);
    await instrument(
      `.cache/languages/${language}.wasm`,
      `packages/workers/${language}/dist/engine.wasm`,
      1024,
    );
  }
  await writeEngineBuild(language);
}
