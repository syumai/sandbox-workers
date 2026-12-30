import { definition } from "../../../engines/php/src/definition.js";

export const phpRuntime = {
  id: definition.id,
  name: "PHP",
  package: "@sandbox-workers/php",
  version: "0.2.3",
  engine: "PHP 8.6.1 / syumai/php-wasm (WASI)",
  enabled: true,
  mode: "script",
  capabilities: [
    "stdout",
    "env-vars",
    "last-expression-result",
    "standard-library",
  ],
  limits: {
    codeBytes: 65536,
    requestBytes: 98304,
    fuel: definition.defaultFuel,
    memoryBytes: 67108864,
  },
} as const;
