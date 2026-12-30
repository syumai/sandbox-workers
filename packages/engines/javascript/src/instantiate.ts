import type {
  SandboxOptions,
  ExecutionLimits,
  SandboxEvaluator,
} from "@sandbox-engines/core";
import { createJavaScriptSession } from "./engine.js";
import { ExecutionLimitError } from "@sandbox-engines/core";
import { evaluation, checkOptions } from "../../shared/result.js";

export { definition } from "./definition.js";

export function instantiate(
  module: WebAssembly.Module,
  _archive: ArrayBuffer | Uint8Array | null,
  options: SandboxOptions,
  limits: ExecutionLimits,
): SandboxEvaluator {
  checkOptions(options);
  const session = createJavaScriptSession(module, {}, limits);
  const envVars = { ...options.env };
  return (code) => {
    const outcome = session.execute({ code, envVars, direct: true });
    if (session.invalid || outcome.error?.name === "ExecutionLimitError")
      throw new ExecutionLimitError(
        outcome.error?.message ?? "JavaScript engine invalidated",
      );
    return evaluation(outcome, limits);
  };
}
