import { build } from "vite-plus/pack";
import { mkdir, writeFile } from "node:fs/promises";
for (const language of ["javascript", "python", "perl", "ruby", "php"]) {
  await mkdir(`packages/${language}/dist`, { recursive: true });
  await build({
    entry: [
      `packages/${language}/src/worker.ts`,
      `packages/${language}/src/metadata.ts`,
    ],
    outDir: `packages/${language}/dist`,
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
  const supportsContexts = !["ruby", "php"].includes(language);
  await writeFile(
    `packages/${language}/dist/worker.d.ts`,
    supportsContexts
      ? [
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
        ].join("\n")
      : [
          "declare const worker: { fetch(request: Request): Promise<Response> };",
          "export default worker;",
          "// Code contexts are not supported for this runtime: GET /interpreter reports",
          "// { contexts: false } and /interpreters/* routes answer 400.",
          "",
        ].join("\n"),
  );
  await writeFile(
    `packages/${language}/dist/metadata.d.ts`,
    `export declare const ${language}Runtime: { readonly id: "${language}"; readonly name: string; readonly package: string; readonly version: string; readonly engine: string; readonly enabled: true; readonly mode: string; readonly capabilities: readonly string[]; readonly limits: { readonly codeBytes: number; readonly requestBytes: number; readonly fuel: number; readonly memoryBytes: number } };\n`,
  );
}
