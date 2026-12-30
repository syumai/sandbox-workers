import { definition } from "../../../engines/python/src/definition.js";

export const pythonRuntime = {
  id: definition.id,
  name: "Python",
  package: "@sandbox-workers/python",
  version: "0.2.3",
  engine: "CPython 3.14.6 / goccy v0.3.0",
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
