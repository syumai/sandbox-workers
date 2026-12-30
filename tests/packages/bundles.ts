import assert from "node:assert/strict";
import { rolldown } from "vite/rolldown";
import { modulesFor } from "@sandbox-engines/cloudflare/dynamic-workers";
import { bundle as core } from "@sandbox-engines/core/bundle";
import { bundle as perl } from "@sandbox-engines/perl/bundle";
import { bundle as ruby } from "@sandbox-engines/ruby/bundle";

const both = modulesFor(perl, ruby, perl, { ...core });
assert.deepEqual(Object.keys(both).sort(), [
  "sandbox-engines/core/index.js",
  "sandbox-engines/perl/engine.wasm",
  "sandbox-engines/perl/index.js",
  "sandbox-engines/perl/stdlib.bin",
  "sandbox-engines/ruby/engine.wasm",
  "sandbox-engines/ruby/index.js",
  "sandbox-engines/ruby/stdlib.bin",
]);
assert.throws(
  () => modulesFor(perl, { ...core, version: "different" }),
  /Incompatible versions.*core/,
);
assert.throws(
  () => modulesFor(perl, { ...core, name: "other" }),
  /Conflicting module.*core.*other/,
);
assert.throws(
  () => modulesFor({ ...core, modules: {} }),
  /missing JavaScript entrypoint/,
);
assert.throws(
  () =>
    modulesFor({
      ...core,
      modules: {
        ...core.modules,
        "../bad.js": { kind: "javascript", source: "" },
      },
    }),
  /Invalid module path/,
);
const transitive = modulesFor({
  ...core,
  name: "app",
  entrypoint: "app.js",
  modules: { "app.js": { kind: "javascript", source: "" } },
  dependencies: [perl],
});
assert.equal(Object.keys(transitive).length, 5);

// Inspect the actual workerd build graph, including static asset imports.
async function graph(specifier: string) {
  const bundle = await rolldown({
    input: "app",
    platform: "neutral",
    resolve: {
      conditionNames: ["workerd", "import"],
      mainFields: ["module", "main"],
    },
    plugins: [
      {
        name: "app",
        resolveId(id) {
          if (id === "app") return process.cwd() + "/app.js";
        },
        load(id) {
          if (id === process.cwd() + "/app.js")
            return `export * from "${specifier}";`;
          if (/\.(bin|wasm)$/.test(id))
            return "export default new ArrayBuffer(0)";
        },
      },
    ],
  });
  try {
    const {
      output: [chunk],
    } = await bundle.generate({ format: "esm" });
    return Object.keys(chunk.modules).join("\n");
  } finally {
    await bundle.close();
  }
}
for (const language of ["javascript", "perl", "php", "python", "ruby"]) {
  const name = "@sandbox-engines/" + language;
  const { bundle } = await import(name + "/bundle");
  const modules = modulesFor(bundle);
  const root = "sandbox-engines/" + language;
  assert.equal(bundle.entrypoint, root + "/index.js");
  assert.ok("js" in modules[core.entrypoint]);
  assert.ok("wasm" in modules[root + "/engine.wasm"]);
  const normal = await graph(name);
  assert.match(normal, /instantiate\.js/);
  assert.doesNotMatch(normal, /bundle(-node)?\.js/);
}
const onlyPerl = await graph("@sandbox-engines/perl/bundle");
assert.match(onlyPerl, /perl\/dist\/engine\.wasm/);
assert.match(onlyPerl, /perl\/dist\/stdlib\.bin/);
assert.doesNotMatch(onlyPerl, /ruby\/|bundle-node/);
console.log("Portable bundles and workerd import isolation verified");
