import { definition } from "../../../engines/javascript/src/definition.js";

export const javascriptRuntime = {
  id: definition.id,
  name: "JavaScript",
  package: "@sandbox-workers/javascript",
  version: "0.3.2",
  engine: "SpiderMonkey 162 / goccy spidermonkey-wasm v0.3.0",
  enabled: true,
  mode: "script",
  capabilities: [
    "console",
    "env-vars",
    "last-expression-result",
    "promises",
    "intl",
    "typescript",
  ],
  limits: {
    codeBytes: 65536,
    requestBytes: 98304,
    fuel: definition.defaultFuel,
    memoryBytes: 67108864,
  },
} as const;
