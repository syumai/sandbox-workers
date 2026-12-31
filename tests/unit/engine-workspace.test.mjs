import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import {
  createSandbox,
  createWorkspace,
  MAX_FILE_BYTES,
} from "@sandbox-engines/core";
import { WorkspaceFile } from "@sandbox-engines/core/files";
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

test("workspace limits apply to initial files and detached snapshots", () => {
  const options = { maxFileBytes: MAX_FILE_BYTES + 1 };
  const file = new Uint8Array(options.maxFileBytes);
  createWorkspace({ file: file.subarray(1) });
  const app = createWorkspace({ "dir/file": file }, options);
  const saved = app.files();
  assert.throws(() => createWorkspace(saved), /limit/);
  assert.equal(
    createWorkspace(saved, options).files()["dir/file"].length,
    file.length,
  );
  assert.throws(
    () => createWorkspace({ file: new Uint8Array(file.length + 1) }, options),
    /limit/,
  );
  for (const maxFileBytes of [0, -1, 1.5, NaN, Infinity, 2 ** 53, null])
    assert.throws(() => createWorkspace({}, { maxFileBytes }), /maxFileBytes/);
});

test("Perl memory64 writes to the configured boundary and rejects an extra byte", async () => {
  const maxFileBytes = MAX_FILE_BYTES + 2;
  const app = createWorkspace(
    { "static.txt": new Uint8Array(maxFileBytes - 1) },
    { maxFileBytes },
  );
  using sandbox = await createSandbox(perl, {
    cwd: "/app",
    mounts: { "/app": app },
  });
  const result = await sandbox.evaluate(`
    open my $f, ">>", "static.txt" or die $!;
    print $f "x";
    close $f or die $!;
    open my $g, ">>", "static.txt" or die $!;
    print $g "y";
    close $g and die "expected file size error";
    42
  `);
  assert.ok(result.ok, result.error?.message);
  const file = app.files()["static.txt"];
  assert.equal(file.length, maxFileBytes);
  assert.equal(file.at(-1), 120);
});

test("new directories inherit the mount limit and other mounts keep their own", async () => {
  const app = createWorkspace({}, { maxFileBytes: MAX_FILE_BYTES + 1 });
  const other = createWorkspace();
  using sandbox = await createSandbox(python, {
    cwd: "/app",
    mounts: { "/app": app, "/other": other },
  });
  const result = await sandbox.evaluate(`import os
os.mkdir("new")
with open("new/file", "wb") as f:
    f.seek(${MAX_FILE_BYTES})
    f.write(b"x")
42`);
  assert.ok(result.ok, result.error?.message);
  assert.equal(app.files()["new/file"].length, MAX_FILE_BYTES + 1);
  await assert.rejects(
    sandbox.evaluate(`with open("/other/file", "wb") as f:
    f.seek(${MAX_FILE_BYTES})
    f.write(b"x")`),
    /limit/,
  );
  assert.equal(other.files().file.length, 0);
});

test("descriptor operations reject growth before allocating beyond the limit", () => {
  const file = new WorkspaceFile([], { maxFileBytes: 4 });
  const { fd_obj: fd } = file.path_open(0, 0n, 0);
  assert.equal(fd.fd_filestat_set_size(4n), 0);
  const bytes = Uint8Array.of(1);
  assert.equal(fd.fd_pwrite(bytes, 3n).ret, 0);
  assert.throws(() => fd.fd_pwrite(bytes, 4n), /limit/);
  assert.throws(() => fd.fd_allocate(3n, 2n), /limit/);
  assert.throws(() => fd.fd_filestat_set_size(5n), /limit/);
  assert.deepEqual(file.data, Uint8Array.of(0, 0, 0, 1));
});
