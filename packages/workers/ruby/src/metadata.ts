import { definition } from "../../../engines/ruby/src/definition.js";

export const rubyRuntime = {
  id: definition.id,
  name: "Ruby",
  package: "@sandbox-workers/ruby",
  version: "0.3.0",
  engine: "CRuby 4.1.0 / syumai/ruby-wasm (WASI)",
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
