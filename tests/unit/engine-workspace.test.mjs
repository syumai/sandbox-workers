import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import {
  createSandbox,
  createWorkspace,
  MAX_FILE_BYTES,
} from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";
import { python } from "@sandbox-engines/python";
import counter from "../integration/engine-workspace.mjs";

test("Perl resumes a counter after closing and recreating the sandbox", async () => {
  assert.equal(await (await counter.fetch()).text(), "42");
});

test("workspace snapshots isolate binary changes, renames and deletions", async () => {
  const input = Buffer.from([1, 2]);
  const files = { "sub/input": input, remove: input };
  const app = createWorkspace(files);
  const other = createWorkspace(files);
  input.fill(0);
  const sandbox = await createSandbox(perl, {
    cwd: "/app",
    mounts: { "/app": app, "/other": other },
  });
  try {
    const result = await sandbox.evaluate(`
      mkdir "new" or die $!;
      open my $f, ">", "new/binary" or die $!;
      print $f pack("C*", 0, 255, 128);
      close $f or die $!;
      rename "sub/input", "renamed" or die $!;
      unlink "remove" or die $!;
      die "cross mount" if rename "renamed", "/other/copy";
      1
    `);
    assert.ok(result.ok, result.error?.message);
  } finally {
    sandbox.close();
  }
  const snapshot = app.files();
  assert.deepEqual(snapshot, {
    renamed: Uint8Array.of(1, 2),
    "new/binary": Uint8Array.of(0, 255, 128),
  });
  snapshot.renamed.fill(0);
  assert.deepEqual(app.files().renamed, Uint8Array.of(1, 2));
  assert.deepEqual(other.files(), {
    "sub/input": Uint8Array.of(1, 2),
    remove: Uint8Array.of(1, 2),
  });
});

test("workspace validates paths, conflicting seeds, reserved mounts and size limits", async () => {
  const bytes = new Uint8Array();
  for (const path of ["", "../bad", "/file", "a/./b", "a//b", "a\0b"])
    assert.throws(() => createWorkspace({ [path]: bytes }), /file path/);
  assert.throws(() => createWorkspace({ a: bytes, "a/b": bytes }), /conflict/);
  assert.throws(
    () => createWorkspace({ big: new Uint8Array(MAX_FILE_BYTES + 1) }),
    /limit/,
  );
  await assert.rejects(
    createSandbox(perl, { mounts: { "/stdlib": createWorkspace() } }),
    /reserved/,
  );
});

test("Python writes into the host workspace and enforces sparse write limits", async () => {
  const app = createWorkspace();
  const sandbox = await createSandbox(python, {
    mounts: { "/app": app },
    cwd: "/app",
  });
  try {
    const result = await sandbox.evaluate(
      'with open("x", "wb") as f:\n    f.write(b"ok")\n42',
    );
    assert.ok(result.ok, result.error?.message);
    assert.deepEqual(app.files().x, Uint8Array.of(111, 107));
    await assert.rejects(
      sandbox.evaluate(
        `with open("large", "wb") as f:\n    f.seek(${MAX_FILE_BYTES})\n    f.write(b"x")`,
      ),
      /limit/,
    );
  } finally {
    sandbox.close();
  }
});
