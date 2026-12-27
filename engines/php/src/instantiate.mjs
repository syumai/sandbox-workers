import { createPHP } from "../../../packages/php/src/engine.mjs";
import { phpRuntime } from "../../../packages/php/src/metadata.ts";
import { executionLimits, managedSandbox } from "@sandbox-engines/core/sandbox";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export function instantiate(module, _archive, options = {}) {
  checkOptions(options);
  const limits = executionLimits(phpRuntime.limits.fuel, options.limits);
  const envVars = { ...options.env };
  const run = createPHP(module, limits);
  const sandbox = managedSandbox(true, limits, (code) => {
    const outcome = run({ code, envVars, direct: true });
    if (outcome.invalid) sandbox.close();
    return evaluation(outcome, limits, outcome.output);
  });
  return sandbox;
}
