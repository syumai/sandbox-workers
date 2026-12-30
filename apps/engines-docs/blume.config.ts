import { defineConfig } from "blume";
import { flexsearch } from "blume/search";

export default defineConfig({
  title: "sandbox-engines",
  description:
    "Embed WebAssembly interpreters in Node.js and workerd with a shared JavaScript API.",
  logo: { text: "sandbox-engines", href: "/" },
  content: { root: "content" },
  theme: { accent: "teal", radius: "md", mode: "system" },
  navigation: {
    repo: "https://github.com/syumai/sandbox-workers/tree/main/packages/engines",
    sidebar: { display: "flat" },
  },
  github: {
    owner: "syumai",
    repo: "sandbox-workers",
    branch: "main",
    dir: "apps/engines-docs",
  },
  search: flexsearch(),
  agents: { llmsTxt: true },
  feedback: false,
  deployment: {
    site:
      process.env.ENGINES_DOCS_SITE_URL ?? "https://sandbox-engines.syumai.dev",
  },
});
