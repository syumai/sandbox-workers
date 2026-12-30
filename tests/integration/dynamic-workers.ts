import assert from "node:assert/strict";
import { perl } from "@sandbox-engines/perl";
import { ruby } from "@sandbox-engines/ruby";
import { exercise } from "./named-engine.mjs";

const origin = process.argv[2] ?? "http://localhost:8796";
const expected = [await exercise(perl), await exercise(ruby)];
for (const path of ["/perl", "/both", "/both"]) {
  const response = await fetch(new URL(path, origin));
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual(
    await response.json(),
    path === "/perl" ? expected.slice(0, 1) : expected,
  );
  console.log(path, "matches the standard engines");
}
