// Generate child ESM from the same workerd entrypoint as a normal import.
// Bundle external npm dependencies here: the child has no package resolver.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { rolldown } from "vite/rolldown";

const { name, version } = JSON.parse(await readFile("package.json", "utf8"));
const language = name.split("/")[1];
const core = language === "core";
const base = "sandbox-engines/" + language;
const entrypoint = base + "/index.js";
const assets = new Set<string>();
const build = await rolldown({
  input: core ? "core-entry" : "dist/worker.mjs",
  platform: "neutral",
  resolve: { mainFields: ["module", "main"] },
  plugins: [
    {
      name: "portable-engine",
      resolveId(id) {
        if (core && id === "core-entry") return resolve("dist/child.js");
        if (!core && /^@sandbox-engines\/core(?:\/|$)/.test(id))
          return { id: "../core/index.js", external: "relative" };
        if (id === "./engine.wasm" || id === "./stdlib.bin") {
          assets.add(id.slice(2));
          return { id, external: "relative" };
        }
      },
      load(id) {
        if (core && id === resolve("dist/child.js"))
          return [
            "index",
            "files",
            "protobuf",
            "sandbox",
            "snapshot",
            "wasi",
            "wasmify",
          ]
            .map((part) => `export * from "./${part}.js";`)
            .join("\n");
      },
    },
  ],
});
const {
  output: [chunk],
} = await build.generate({ format: "esm", minify: true });
await build.close();
const expected = new Set([
  "../core/index.js",
  ...Array.from(assets, (file) => "./" + file),
]);
for (const path of [...chunk.imports, ...chunk.dynamicImports])
  if (core || !expected.has(path))
    throw new Error("Unexpected child dependency: " + path);
if (!core && !assets.has("engine.wasm")) throw new Error("Missing engine.wasm");
const metadata = JSON.stringify({ name, version, entrypoint });
const js = JSON.stringify(chunk.code);
for (const node of core ? [false] : [false, true]) {
  const imports: string[] = [];
  const entries = [
    `${JSON.stringify(entrypoint)}:{kind:"javascript",source:${js}}`,
  ];
  if (!core)
    imports.push(
      'import {bundle as core} from "@sandbox-engines/core/bundle";',
    );
  if (node)
    imports.push(
      'import {readFileSync} from "node:fs";',
      "const read = path => Uint8Array.from(readFileSync(new URL(path,import.meta.url))).buffer;",
    );
  for (const file of [...assets].sort()) {
    const wasm = file === "engine.wasm";
    const key = wasm ? "wasm" : "archive";
    imports.push(
      node
        ? `const ${key}=read("./${file}");`
        : `import ${key} from "./${file}";`,
    );
    entries.push(
      `"${base}/${file}":${wasm ? '{kind:"wasm",module:wasm}' : '{kind:"data",bytes:archive}'}`,
    );
  }
  await writeFile(
    node ? "dist/bundle-node.js" : "dist/bundle.js",
    `${imports.join("\n")}
export const bundle={...${metadata},dependencies:[${core ? "" : "core"}],modules:{${entries.join(",")}}};
`,
  );
}
await writeFile(
  "dist/bundle.d.ts",
  `import type {EngineBundle} from "${core ? "./bundles.js" : "@sandbox-engines/core"}";
export declare const bundle: EngineBundle;
`,
);
