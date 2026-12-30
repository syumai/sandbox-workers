import { createHash } from "node:crypto";
import { writeFile, copyFile, cp, mkdir, readFile, rm } from "node:fs/promises";
// Use the same metered binary, archive and notices as the Worker package.
import { basename, resolve } from "node:path";
import { build } from "vite-plus/pack";
const language = basename(process.cwd());
if (
  !["perl", "php", "ruby", "python", "javascript"].includes(language) ||
  resolve(import.meta.dirname, language) !== process.cwd()
)
  throw new Error("Run from an engine package directory");
const source = "../../workers/" + language;
const archive = ["python", "perl", "ruby"].includes(language);
await build({
  entry: ["src/instantiate.mjs"],
  outDir: "dist",
  clean: false,
  fixedExtension: false,
  dts: false,
  platform: "neutral",
  target: "es2022",
  inputOptions: { resolve: { mainFields: ["module", "main"] } },
  deps: {
    neverBundle: [/^@sandbox-engines\//],
    alwaysBundle: /^[^./]/,
    onlyBundle: false,
  },
});
const { sha256 } = JSON.parse(
  await readFile(source + "/src/engine-build.json", "utf8"),
);
const bytes = await readFile(source + "/dist/engine.wasm");
if (
  createHash("sha256").update(bytes).digest("hex") !== sha256 ||
  !WebAssembly.Module.imports(new WebAssembly.Module(bytes)).some(
    (i) => i.module === "sandbox" && i.name === "tick",
  )
)
  throw new Error(
    "Expected the verified, metered engine. Run pnpm run build:languages first.",
  );
await mkdir("dist", { recursive: true });
await copyFile(source + "/dist/engine.wasm", "dist/engine.wasm");
if (archive) await copyFile(source + "/dist/stdlib.bin", "dist/stdlib.bin");
// Both entry points expose the same named engine.
// Keep static asset imports specific to the selected language and platform.
await writeFile(
  "dist/index.d.ts",
  `import type { SandboxEngine } from "@sandbox-engines/core";
export declare const ${language}: SandboxEngine & { readonly id: "${language}" };
`,
);
for (const name of ["worker", "node"]) {
  await copyFile(
    "../shared/" + name + (archive ? "" : "-single") + ".mjs",
    `dist/${name}-engine.mjs`,
  );
  await writeFile(
    `dist/${name}.mjs`,
    `export { default as ${language} } from "./${name}-engine.mjs";\n`,
  );
}
// This generated directory can contain licenses removed in a newer release.
await rm("licenses", { recursive: true, force: true });
for (const name of ["THIRD_PARTY_NOTICES.md", "licenses"])
  await cp(source + "/" + name, name, { recursive: true });
