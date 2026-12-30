import { definition } from "../../../engines/perl/src/definition.js";

export const perlRuntime = {
  id: definition.id,
  name: "Perl",
  package: "@sandbox-workers/perl",
  version: "0.3.0",
  engine: "Perl 5.44.0 / goccy v0.3.2",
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
