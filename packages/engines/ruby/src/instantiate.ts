import type {
  SandboxOptions,
  ExecutionLimits,
  SandboxEvaluator,
} from "@sandbox-engines/core";
import { rubyDriver } from "./engine.js";
import { directSession, checkOptions } from "../../shared/result.js";
import { definition } from "./definition.js";
export { definition };

export function instantiate(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  options: SandboxOptions,
  limits: ExecutionLimits,
): SandboxEvaluator {
  checkOptions(options);
  return directSession(module, archive, rubyDriver, options, limits, {
    initialFuel: definition.defaultFuel,
  });
}
