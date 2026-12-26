import { runPHP } from "../../../packages/php/src/engine.mjs";
import { phpRuntime } from "../../../packages/php/src/metadata.ts";
import { executionLimits, managedSandbox } from "@sandbox-engines/core/sandbox";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export function instantiate(module, _archive, options = {}) {
  checkOptions(options);
  const limits = executionLimits(phpRuntime.limits.fuel, options.limits);
  const envVars = { ...options.env };
  return managedSandbox(false, limits, (code) => {
    const outcome = runPHP(module, { code, envVars, direct: true }, limits);
    return evaluation(outcome, limits, outcome.output);
  });
}
