import type {
  SandboxOptions,
  ExecutionLimits,
  SandboxEvaluator,
} from "@sandbox-engines/core";
import { createPHP } from "./engine.js";
import { evaluation, checkOptions } from "../../shared/result.js";

export { definition } from "./definition.js";

export function instantiate(
  module: WebAssembly.Module,
  _archive: ArrayBuffer | Uint8Array | null,
  options: SandboxOptions,
  limits: ExecutionLimits,
): SandboxEvaluator {
  checkOptions(options);
  const envVars = { ...options.env };
  const run = createPHP(module, limits);
  return (code, invalidate) => {
    const outcome = run({ code, envVars, direct: true });
    if (outcome.invalid) invalidate();
    return evaluation(outcome, limits, outcome.output);
  };
}
