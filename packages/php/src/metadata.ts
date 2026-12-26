export const phpRuntime = {
  id: "php",
  name: "PHP",
  package: "@sandbox-workers/php",
  version: "0.2.1",
  engine: "PHP 8.5.14 / syumai/php-wasm (WASI)",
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
    fuel: 10000000,
    memoryBytes: 67108864,
  },
} as const;
