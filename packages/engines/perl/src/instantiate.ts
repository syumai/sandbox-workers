import type { WasmifyContext } from "@sandbox-engines/core/wasmify";
import type {
  SandboxOptions,
  ExecutionLimits,
  SandboxEvaluator,
} from "@sandbox-engines/core";
import { capturePerl, perlDriver } from "./engine.js";
import { directSession } from "../../shared/result.js";
export { definition } from "./definition.js";

export function instantiate(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  options: SandboxOptions,
  limits: ExecutionLimits,
): SandboxEvaluator {
  const { cwd } = options;
  if (cwd !== undefined && (!cwd.startsWith("/") || cwd.includes("\0")))
    throw new Error("Invalid cwd");
  // Direct Perl preserves native scalars and %ENV between evaluations.
  const driver = {
    ...perlDriver,
    sessionBoot: undefined,
    sessionExecute(ctx: WasmifyContext, { code }: { code: string }) {
      const result = capturePerl(ctx, code, limits.interpreterResponseBytes);
      return result.ok
        ? { results: [{ json: result.value }] }
        : { results: [], error: { name: "PerlError", message: result.error } };
    },
  };
  return directSession(module, archive, driver, options, limits, {
    env: options.env,
    afterBoot(ctx) {
      if (cwd === undefined) return;
      const hex = Array.from(new TextEncoder().encode(cwd), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      driver.evaluate(
        ctx,
        `chdir(pack("H*", "${hex}")) or die "Invalid cwd"; "ok"`,
      );
    },
  });
}
