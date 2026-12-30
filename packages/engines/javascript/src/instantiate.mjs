import { createJavaScriptSession } from "./engine.mjs";
import { ExecutionLimitError } from "@sandbox-engines/core";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export { definition } from "./definition.js";

export function instantiate(module, _archive, options, limits) {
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
