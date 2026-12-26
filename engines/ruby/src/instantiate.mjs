import { runRuby } from "../../../packages/ruby/src/engine.mjs";
import { rubyRuntime } from "../../../packages/ruby/src/metadata.ts";
import { executionLimits, managedSandbox } from "@sandbox-engines/core/sandbox";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export function instantiate(module, _archive, options = {}) {
  checkOptions(options);
  const limits = executionLimits(rubyRuntime.limits.fuel, options.limits);
  const envVars = { ...options.env };
  return managedSandbox(false, limits, async (code) => {
    const outcome = await runRuby(
      module,
      { code, envVars, direct: true },
      limits,
    );
    return evaluation(outcome, limits, outcome.output);
  });
}
