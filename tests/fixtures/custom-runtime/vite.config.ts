import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    cloudflare({
      inspectorPort: false,
      auxiliaryWorkers: [
        {
          config: {
            name: "sandbox-custom-runtime-fixture-engine",
            compatibilityDate: "2026-09-04",
            entrypoint: "./runtime.ts",
          },
        },
      ],
    }),
  ],
});
