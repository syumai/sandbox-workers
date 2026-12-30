import type {
  SandboxOptions,
  ExecutionLimits,
  SandboxEvaluator,
} from "@sandbox-engines/core";
import { pythonDriver } from "./engine.js";
import { directSession, checkOptions } from "../../shared/result.js";

export { definition } from "./definition.js";

export function instantiate(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  options: SandboxOptions,
  limits: ExecutionLimits,
): SandboxEvaluator {
  checkOptions(options, { mounts: true, cwd: true });
  const { cwd } = options;
  if (cwd !== undefined && (!cwd.startsWith("/") || cwd.includes("\0")))
    throw new Error("Invalid cwd");
  return directSession(module, archive, pythonDriver, options, limits, {
    afterBoot(ctx) {
      if (cwd !== undefined)
        pythonDriver.evaluate(
          ctx,
          `__sandbox_os.chdir(${JSON.stringify(cwd)})\n__sandbox_sys.path.insert(0, __sandbox_os.getcwd())\nNone`,
        );
    },
  });
}
