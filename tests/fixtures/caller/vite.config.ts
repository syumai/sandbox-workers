import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";
import { engine } from "../../../deploy/engine.ts";

export default defineConfig({
  plugins: [
    cloudflare({
      inspectorPort: false,
      auxiliaryWorkers: [
        {
          config: {
            ...engine("javascript").worker,
            entrypoint: "../../../engine/index.ts",
          },
        },
        {
          config: {
            ...engine("python").worker,
            entrypoint: "../../../engine/python.ts",
          },
        },
      ],
    }),
  ],
});
