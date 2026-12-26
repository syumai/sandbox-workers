import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { execFileSync } from "node:child_process";

// cf build also runs directly on Cloudflare, without package scripts.
execFileSync(process.execPath, ["build.mjs"], { stdio: "inherit" });

export default defineConfig({
  plugins: [cloudflare({ inspectorPort: false })],
  publicDir: false,
});
