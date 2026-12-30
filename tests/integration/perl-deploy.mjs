import { createSandbox } from "@sandbox-engines/core";
// Optional integration check against a local yusukebe/perl-deploy checkout.
import { perl } from "@sandbox-engines/perl";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const root = process.argv[2];
if (!root)
  throw new Error(
    "Usage: node tests/integration/perl-deploy.mjs <perl-deploy checkout>",
  );
const adapter = (name) =>
  readFileSync(join(root, "packages/server/src/sandbox", name), "utf8");
const files = {
  "app.psgi": readFileSync(join(root, "examples/hello/app.psgi")),
};
const sandbox = await createSandbox(perl, {
  mounts: { "/app": { readonly: true, files } },
  limits: { fuel: 2_000_000_000 },
});
async function evaluate(code) {
  const result = await sandbox.evaluate(code);
  assert.ok(result.ok, result.error?.message);
  return result.value;
}
try {
  assert.equal(
    await evaluate(
      [
        adapter("psgi.pl"),
        adapter("cgi.pl"),
        `PerlDeploy::start('{"entry":"app.psgi"}')`,
      ].join("\n"),
    ),
    "started",
  );
  assert.equal(await evaluate("PerlDeploy::load()"), "loaded");
  for (const path of ["/one", "/two"]) {
    const request = JSON.stringify({
      method: "POST",
      path,
      headers: {},
      scheme: "https",
      query: "",
    });
    const [status, body] = (
      await evaluate(`PerlDeploy::handle('${request}', '616263')`)
    ).split("\n");
    assert.equal(JSON.parse(status).status, 200);
    const text = Buffer.from(body, "hex").toString();
    assert.ok(text.includes("Path: " + path));
    assert.ok(text.includes("Body bytes: 3"));
    console.log(text);
  }
} finally {
  sandbox.close();
}
