import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { basename, dirname } from "node:path";
import { globSync, readFileSync } from "node:fs";

const runtimes = globSync("packages/workers/*/src/metadata.ts").map((file) =>
  basename(dirname(dirname(file))),
);
const docs = "apps/workers-docs/content";
const deploy = "https://deploy.workers.cloudflare.com/";
const button = `[![Deploy to Cloudflare](${deploy}button)]`;

function checkButtons(file, languages) {
  const source = readFileSync(file, "utf8");
  const html = file.endsWith(".html");
  const badge = html ? `src="${deploy}button"` : button;
  assert.equal(source.split(badge).length - 1, languages.length, file);

  for (const language of languages) {
    const template = `https://github.com/syumai/sandbox-workers/tree/main/templates/${language}`;
    const link = `${deploy}?url=${encodeURIComponent(template)}`;
    const markdown = `${button}(${link})`;
    const message = `${file} missing or mislabeled ${language} button`;
    if (html) {
      const anchor = source
        .match(/<a\s[^>]*>[\s\S]*?<\/a>/g)
        ?.find((a) => a.includes(`href="${link}"`));
      assert.ok(anchor?.includes(badge), message);
      assert.ok(
        anchor.toLowerCase().includes(`<span>${language}</span`),
        message,
      );
    } else if (file === "README.md") {
      const row = source.split("\n").find((line) => line.includes(markdown));
      assert.equal(row?.split("|")[1]?.trim().toLowerCase(), language, message);
    } else if (file === `${docs}/deploy.md`) {
      const section = source
        .split(/^### /m)
        .find((part) => part.includes(markdown));
      assert.equal(section?.split("\n")[0].toLowerCase(), language, message);
    } else {
      assert.ok(source.includes(markdown), message);
    }
  }
}

test("deployment guides and Playground offer every runtime", () => {
  assert.ok(runtimes.length > 0);
  for (const file of [
    "README.md",
    `${docs}/deploy.md`,
    "apps/playground/ui/index.html",
  ]) {
    checkButtons(file, runtimes);
  }
});

for (const language of runtimes) {
  test(`${language} deploy buttons point to the matching source template`, () => {
    const template = `templates/${language}`;
    const pin = JSON.parse(
      readFileSync(`${template}/runtime-source.json`, "utf8"),
    );
    assert.equal(pin.language, language);
    for (const file of [
      `${docs}/runtimes/${language}.md`,
      `packages/workers/${language}/README.md`,
      `${template}/README.md`,
    ]) {
      checkButtons(file, [language]);
    }
  });
}
