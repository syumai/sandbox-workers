import { rubyDriver } from "./engine.mjs";
import { directSession, checkOptions } from "../../shared/result.mjs";
import { definition } from "./definition.js";
export { definition };

export function instantiate(module, archive, options, limits) {
  checkOptions(options);
  return directSession(module, archive, rubyDriver, options, limits, {
    initialFuel: definition.defaultFuel,
  });
}
