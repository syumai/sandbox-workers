import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, readFile } from "node:fs/promises";
// Use the same metered binary, archive and notices as the Worker package.
const source = "../../packages/perl";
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
    "Expected the verified, metered Perl engine. Run pnpm run build:languages first.",
  );
await mkdir("dist", { recursive: true });
for (const name of ["engine.wasm", "stdlib.bin"])
  await copyFile("../../packages/perl/dist/" + name, "dist/" + name);
for (const name of ["worker.mjs", "node.mjs", "index.d.ts"])
  await copyFile("src/" + name, "dist/" + name);
for (const name of ["THIRD_PARTY_NOTICES.md", "licenses"])
  await cp("../../packages/perl/" + name, name, { recursive: true });
