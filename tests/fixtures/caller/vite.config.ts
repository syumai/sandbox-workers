import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";
import { runtime } from "../../../apps/playground/workers/runtime.ts";

export default defineConfig({
  plugins: [
    cloudflare({
      inspectorPort: false,
      auxiliaryWorkers: (["javascript", "python"] as const).map((language) => ({
        config: runtime(
          language,
          `../../../apps/playground/workers/${language}/worker.ts`,
        ).worker,
      })),
    }),
  ],
});
