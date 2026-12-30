import { createPHP } from "./engine.mjs";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export { definition } from "./definition.js";

export function instantiate(module, _archive, options, limits) {
  checkOptions(options);
  const envVars = { ...options.env };
  const run = createPHP(module, limits);
  return (code, invalidate) => {
    const outcome = run({ code, envVars, direct: true });
    if (outcome.invalid) invalidate();
    return evaluation(outcome, limits, outcome.output);
  };
}
