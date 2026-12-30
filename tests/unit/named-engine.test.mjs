import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { perl } from "@sandbox-engines/perl";
import { ruby } from "@sandbox-engines/ruby";
import { exercise } from "../integration/named-engine.mjs";

for (const engine of [perl, ruby]) {
  test(`${engine.id} implements the common sandbox contract`, async () => {
    const named = await exercise(engine);
    assert.deepEqual(named, {
      first: { ok: true, value: 42, stdout: "out", stderr: "err\n" },
      failure: false,
      next: { ok: true, value: 43, stdout: "", stderr: "" },
      files: engine.id === "perl" ? "saved" : "TypeError",
      closed: true,
      afterClose: "Error",
      badLimit: "RangeError",
      limit: "ExecutionLimitError",
      invalid: true,
    });
  });
}
