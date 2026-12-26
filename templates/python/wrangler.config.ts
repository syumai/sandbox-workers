import { defineWranglerConfig } from "wrangler/experimental-config";

export default defineWranglerConfig({
  build: { command: "node build.mjs" },
  rules: [{ type: "Data", globs: ["**/*.bin"], fallthrough: true }],
});
