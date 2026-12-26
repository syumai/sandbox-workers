import { createJavaScriptSession } from "../../../packages/javascript/src/engine.mjs";
import { javascriptRuntime } from "../../../packages/javascript/src/metadata.ts";
import { ExecutionLimitError } from "@sandbox-engines/core";
import { executionLimits, managedSandbox } from "@sandbox-engines/core/sandbox";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export function instantiate(module, _archive, options = {}) {
  checkOptions(options);
  const limits = executionLimits(javascriptRuntime.limits.fuel, options.limits);
  const session = createJavaScriptSession(module, {}, limits);
  const envVars = { ...options.env };
  return managedSandbox(true, limits, (code) => {
    const outcome = session.execute({ code, envVars, direct: true });
    if (session.invalid || outcome.error?.name === "ExecutionLimitError")
      throw new ExecutionLimitError(
        outcome.error?.message ?? "JavaScript engine invalidated",
      );
    return evaluation(outcome, limits);
  });
}
