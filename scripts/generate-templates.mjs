import {
  packageManager,
  pnpmConfig,
  tools,
  cloudflareConfig,
  wranglerConfig,
} from "../packages/cli/bin/config.mjs";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
// The pin (commit + sha256 of its tarball) lives in template-pin.json so
// scripts/pin-templates.mjs can update it without touching this script.
const { commit, sha256 } = JSON.parse(
  await readFile("scripts/template-pin.json", "utf8"),
);
for (const language of ["javascript", "python", "perl", "ruby"]) {
  const directory = `templates/${language}`;
  await mkdir(directory, { recursive: true });
  // Code contexts (an Interpreter Durable Object backing memory snapshots)
  // are not supported for Ruby; see docs/sandbox-1-0-design.md.
  const contextsSupported = language !== "ruby";
  const write = (name, value) =>
    writeFile(
      `${directory}/${name}`,
      typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
    );
  await write("pnpm-workspace.yaml", pnpmConfig);
  await write("package.json", {
    name: `sandbox-${language}-worker`,
    private: true,
    type: "module",
    license: "MIT",
    packageManager,
    scripts: {
      build: "node build.mjs",
      dev: "cf dev",
      deploy: "cf deploy",
      "dry-run": "cf deploy --dry-run",
    },
    devDependencies: tools,
    engines: { node: ">=24" },
  });
  await write(
    "cloudflare.config.ts",
    cloudflareConfig(language, contextsSupported, true),
  );
  await write("wrangler.config.ts", wranglerConfig(true));
  await write("runtime-source.json", {
    language,
    commit,
    url: `https://api.github.com/repos/syumai/sandbox-workers/tarball/${commit}`,
    sha256,
  });
  await write(
    ".gitignore",
    "node_modules/\n.runtime-build/\nruntime/\n.cloudflare/\n.wrangler/\n.dev.vars\n",
  );
  await write(".node-version", "24\n");
  await copyFile("scripts/template-build.mjs", `${directory}/build.mjs`);
  await copyFile("LICENSE", `${directory}/LICENSE`);
  const readme = await readFile("scripts/template-readme.md", "utf8");
  await write("README.md", renderTemplate(readme, language, contextsSupported));
}
// Minimal templating: {{language}}/{{BINDING}} substitution and
// {{#sessions}}...{{/sessions}} / {{^sessions}}...{{/sessions}} blocks kept
// or dropped for the language.
function renderTemplate(text, language, sessionsSupported) {
  return text
    .replace(/{{#sessions}}\n([\s\S]*?){{\/sessions}}\n/g, (_, block) =>
      sessionsSupported ? block : "",
    )
    .replace(/{{\^sessions}}\n([\s\S]*?){{\/sessions}}\n/g, (_, block) =>
      sessionsSupported ? "" : block,
    )
    .replaceAll("{{BINDING}}", language.toUpperCase())
    .replaceAll("{{language}}", language);
}
