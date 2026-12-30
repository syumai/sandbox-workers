import { build } from "vite-plus/pack";
import { mkdir, writeFile } from "node:fs/promises";
for (const language of ["javascript", "python", "perl", "ruby", "php"]) {
  await mkdir(`packages/workers/${language}/dist`, { recursive: true });
  // The template manifest verifies worker.js and its binary assets. Keep
  // metadata standalone so the Worker doesn't import an unhashed JS chunk.
  for (const entry of ["worker", "metadata"]) {
    await build({
      entry: [`packages/workers/${language}/src/${entry}.ts`],
      outDir: `packages/workers/${language}/dist`,
      // Preserve the metered engine and stdlib already in dist.
      clean: false,
      fixedExtension: false,
      dts: false,
      platform: "neutral",
      inputOptions: { resolve: { mainFields: ["module", "main"] } },
      target: "es2022",
      deps: {
        neverBundle: [/^cloudflare:/, /\.(wasm|bin)$/],
        alwaysBundle: /^[^./]/,
        onlyBundle: false,
      },
    });
  }

  await writeFile(
    `packages/workers/${language}/dist/worker.d.ts`,
    [
      "declare const worker: { fetch(request: Request): Promise<Response> };",
      "export default worker;",
      "// Bind this in the consuming Worker's cloudflare.config.ts as INTERPRETER to use",
      "// code contexts. Declare the Interpreter export with SQLite storage.",
      "// INTERPRETER is optional: deployed without it, this Worker still serves plain",
      "// /execute (stateless mode); GET /interpreter reports { contexts: false }.",
      "export interface Env {",
      "  INTERPRETER?: DurableObjectNamespace;",
      "}",
      "export declare class Interpreter {",
      "  constructor(ctx: DurableObjectState, env: unknown);",
      "  fetch(request: Request): Promise<Response>;",
      "}",
      "",
    ].join("\n"),
  );
  await writeFile(
    `packages/workers/${language}/dist/metadata.d.ts`,
    `export declare const ${language}Runtime: { readonly id: "${language}"; readonly name: string; readonly package: string; readonly version: string; readonly engine: string; readonly enabled: true; readonly mode: string; readonly capabilities: readonly string[]; readonly limits: { readonly codeBytes: number; readonly requestBytes: number; readonly fuel: number; readonly memoryBytes: number } };\n`,
  );
}
