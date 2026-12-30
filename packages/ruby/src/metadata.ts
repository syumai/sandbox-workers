export const rubyRuntime = {
  id: "ruby",
  name: "Ruby",
  package: "@sandbox-workers/ruby",
  version: "0.2.2",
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
    fuel: 30000000,
    memoryBytes: 67108864,
  },
} as const;
