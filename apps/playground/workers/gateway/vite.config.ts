import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, loadEnv } from "vite-plus";
import { runtime } from "../runtime.ts";

const languages = ["javascript", "python", "perl", "ruby", "php"] as const;

export default defineConfig(({ command, mode }) => {
  const dev = command === "serve";
  const { TEST_IDLE_TTL_MS } = loadEnv(mode, ".", "TEST_");
  return {
    publicDir: "../../../../dist/ui",
    plugins: [
      cloudflare({
        inspectorPort: false,
        // Keep each production Worker independently deployable.
        auxiliaryWorkers: dev
          ? languages.map((language) => ({
              config: runtime(language, `../${language}/worker.ts`).worker,
              devOnly: true,
            }))
          : [],
        config: (config) => {
          if (dev) {
            const env = (config.worker.env ??= {});
            if (mode === "workspace")
              env.SANDBOX_FILE_API = { type: "text", value: "enabled" };
            if (TEST_IDLE_TTL_MS)
              env.SANDBOX_IDLE_TTL_MS = {
                type: "text",
                value: TEST_IDLE_TTL_MS,
              };
          }
          return config;
        },
      }),
    ],
  };
});
