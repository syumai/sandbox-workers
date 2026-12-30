// Pure Node unit tests for @sandbox-workers/core's Workspace. No Workers runtime needed.
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Workspace, WorkspaceError, LIMITS } from "@sandbox-workers/core";

test("write then read round-trips utf-8 content", () => {
  const ws = new Workspace();
  ws.write("/workspace/a.txt", "/workspace", "hello");
  const result = ws.read("/workspace/a.txt", "/workspace");
  assert.equal(result.content, "hello");
  assert.equal(result.size, 5);
  assert.equal(result.encoding, "utf-8");
  assert.equal(result.isBinary, false);
});

test("write/read round-trips base64 binary content", () => {
  const ws = new Workspace();
  const bytes = Uint8Array.from([0, 1, 2, 255, 254]);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const b64 = btoa(binary);
  ws.write("/workspace/bin.dat", "/workspace", b64, { encoding: "base64" });
  const result = ws.read("/workspace/bin.dat", "/workspace", {
    encoding: "base64",
  });
  assert.equal(result.content, b64);
  assert.equal(result.isBinary, true);
});

test("relative paths resolve against cwd", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/sub", "/workspace");
  ws.write("file.txt", "/workspace/sub", "x");
  const result = ws.read("/workspace/sub/file.txt", "/workspace");
  assert.equal(result.content, "x");
});

test("path escape above /workspace is rejected with EACCES", () => {
  const ws = new Workspace();
  assert.throws(
    () => ws.read("../../etc/passwd", "/workspace"),
    (err) => err instanceof WorkspaceError && err.code === "EACCES",
  );
  assert.throws(
    () => ws.read("/etc/passwd", "/workspace"),
    (err) => err instanceof WorkspaceError && err.code === "EACCES",
  );
});

test("read of a missing file is ENOENT", () => {
  const ws = new Workspace();
  assert.throws(
    () => ws.read("/workspace/missing.txt", "/workspace"),
    (err) => err.code === "ENOENT",
  );
});

test("read of a directory is EISDIR", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/dir", "/workspace");
  assert.throws(
    () => ws.read("/workspace/dir", "/workspace"),
    (err) => err.code === "EISDIR",
  );
});

test("write through a non-directory parent is ENOTDIR", () => {
  const ws = new Workspace();
  ws.write("/workspace/file.txt", "/workspace", "x");
  assert.throws(
    () => ws.write("/workspace/file.txt/child.txt", "/workspace", "x"),
    (err) => err.code === "ENOTDIR",
  );
});

test("mkdir without recursive fails on missing parent (ENOENT) and existing path (EEXIST)", () => {
  const ws = new Workspace();
  assert.throws(
    () => ws.mkdir("/workspace/a/b", "/workspace"),
    (err) => err.code === "ENOENT",
  );
  ws.mkdir("/workspace/a", "/workspace");
  assert.throws(
    () => ws.mkdir("/workspace/a", "/workspace"),
    (err) => err.code === "EEXIST",
  );
});

test("mkdir recursive creates intermediate directories", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/a/b/c", "/workspace", { recursive: true });
  assert.deepEqual(ws.exists("/workspace/a/b/c", "/workspace"), {
    exists: true,
  });
});

test("list returns entries with absolute paths, recursive walks subdirectories", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/sub", "/workspace");
  ws.write("/workspace/top.txt", "/workspace", "1");
  ws.write("/workspace/sub/nested.txt", "/workspace", "22");
  const shallow = ws.list("/workspace", "/workspace");
  const paths = shallow.entries.map((e) => e.path).sort();
  assert.deepEqual(paths, ["/workspace/sub", "/workspace/top.txt"]);
  const deep = ws.list("/workspace", "/workspace", { recursive: true });
  const deepPaths = deep.entries.map((e) => e.path).sort();
  assert.deepEqual(deepPaths, [
    "/workspace/sub",
    "/workspace/sub/nested.txt",
    "/workspace/top.txt",
  ]);
});

test("delete rejects any directory (even empty) without recursive; recursive deletes contents; force ignores missing", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/sub", "/workspace");
  ws.write("/workspace/sub/f.txt", "/workspace", "x");
  // A non-empty directory without recursive fails EISDIR (not ENOTEMPTY —
  // deleteFile() refuses directories outright, mirroring the SDK).
  assert.throws(
    () => ws.delete("/workspace/sub", "/workspace"),
    (err) => err.code === "EISDIR",
  );
  // An empty directory without recursive also fails EISDIR.
  ws.mkdir("/workspace/empty", "/workspace");
  assert.throws(
    () => ws.delete("/workspace/empty", "/workspace"),
    (err) => err.code === "EISDIR",
  );
  ws.delete("/workspace/sub", "/workspace", { recursive: true });
  assert.deepEqual(ws.exists("/workspace/sub", "/workspace"), {
    exists: false,
  });
  ws.delete("/workspace/empty", "/workspace", { recursive: true });
  assert.deepEqual(ws.exists("/workspace/empty", "/workspace"), {
    exists: false,
  });
  // force on a missing path does not throw
  ws.delete("/workspace/missing", "/workspace", { force: true });
});

test("rename moves a file and rejects overwriting a non-empty directory", () => {
  const ws = new Workspace();
  ws.write("/workspace/a.txt", "/workspace", "x");
  ws.rename("/workspace/a.txt", "/workspace/b.txt", "/workspace");
  assert.deepEqual(ws.exists("/workspace/a.txt", "/workspace"), {
    exists: false,
  });
  assert.equal(ws.read("/workspace/b.txt", "/workspace").content, "x");

  ws.mkdir("/workspace/dir", "/workspace");
  ws.write("/workspace/dir/inner.txt", "/workspace", "y");
  assert.throws(
    () => ws.rename("/workspace/b.txt", "/workspace/dir", "/workspace"),
    (err) => err.code === "EISDIR",
  );
  ws.mkdir("/workspace/dir2", "/workspace");
  assert.throws(
    () => ws.rename("/workspace/dir2", "/workspace/dir", "/workspace"),
    (err) => err.code === "ENOTEMPTY",
  );
});

test("stat reports type, size, and updatedAt", () => {
  const ws = new Workspace();
  ws.write("/workspace/a.txt", "/workspace", "hello");
  const s = ws.stat("/workspace/a.txt", "/workspace");
  assert.equal(s.type, "file");
  assert.equal(s.size, 5);
  assert.ok(s.updatedAt > 0);
  const dirStat = ws.stat("/workspace", "/workspace");
  assert.equal(dirStat.type, "directory");
});

test("per-file limit is enforced (EFBIG), with maxSize/actualSize in details", () => {
  const ws = new Workspace();
  const big = "x".repeat(LIMITS.MAX_FILE_BYTES + 1);
  assert.throws(
    () => ws.write("/workspace/big.txt", "/workspace", big),
    (err) =>
      err.code === "EFBIG" &&
      err.details.maxSize === LIMITS.MAX_FILE_BYTES &&
      err.details.actualSize === LIMITS.MAX_FILE_BYTES + 1,
  );
});

test("total workspace size limit is enforced (ENOSPC)", () => {
  const ws = new Workspace();
  // Fill close to the cap with one big-but-legal file, then try to exceed it.
  const chunk = "x".repeat(LIMITS.MAX_FILE_BYTES);
  const filesNeeded = Math.floor(
    LIMITS.MAX_TOTAL_BYTES / LIMITS.MAX_FILE_BYTES,
  );
  for (let i = 0; i < filesNeeded; i++) {
    ws.write(`/workspace/f${i}.txt`, "/workspace", chunk);
  }
  assert.throws(
    () => ws.write("/workspace/overflow.txt", "/workspace", "x"),
    (err) => err.code === "ENOSPC",
  );
});

test("entry count limit is enforced (ENOSPC)", () => {
  const ws = new Workspace();
  for (let i = 0; i < LIMITS.MAX_ENTRIES; i++) {
    ws.write(`/workspace/f${i}.txt`, "/workspace", "x");
  }
  assert.throws(
    () => ws.write("/workspace/overflow.txt", "/workspace", "x"),
    (err) => err.code === "ENOSPC",
  );
});

test("changes(since) reports created, updated, and deleted paths", () => {
  const ws = new Workspace();
  ws.write("/workspace/a.txt", "/workspace", "1");
  const first = ws.changes();
  assert.deepEqual(first.created.sort(), ["/workspace/a.txt"]);
  assert.deepEqual(first.updated, []);
  assert.deepEqual(first.deleted, []);

  ws.write("/workspace/a.txt", "/workspace", "2");
  ws.write("/workspace/b.txt", "/workspace", "3");
  const second = ws.changes(first.snapshot);
  assert.deepEqual(second.created, ["/workspace/b.txt"]);
  assert.deepEqual(second.updated, ["/workspace/a.txt"]);
  assert.deepEqual(second.deleted, []);

  ws.delete("/workspace/a.txt", "/workspace");
  const third = ws.changes(second.snapshot);
  assert.deepEqual(third.deleted, ["/workspace/a.txt"]);
});

test("serialize/load round-trips the tree", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/sub", "/workspace");
  ws.write("/workspace/sub/f.txt", "/workspace", "hello");
  ws.write("/workspace/top.txt", "/workspace", "world");
  const rows = ws.serialize();
  // 2 files + the "sub" directory itself (serialize() now also emits
  // directories as {data: null} rows; see docs/sandbox-1-0-design.md).
  assert.equal(rows.length, 3);

  const restored = Workspace.load(rows);
  assert.equal(
    restored.read("/workspace/sub/f.txt", "/workspace").content,
    "hello",
  );
  assert.equal(
    restored.read("/workspace/top.txt", "/workspace").content,
    "world",
  );
});

test("moduleSource only serves .js/.mjs/.json under /workspace", () => {
  const ws = new Workspace();
  ws.write("/workspace/lib.mjs", "/workspace", "export const x = 1;");
  ws.write("/workspace/data.json", "/workspace", "{}");
  ws.write("/workspace/notes.txt", "/workspace", "hi");

  const mjs = ws.moduleSource("lib.mjs", "");
  assert.equal(mjs.ok, true);
  assert.equal(new TextDecoder().decode(mjs.source), "export const x = 1;");

  const json = ws.moduleSource("data.json", "lib.mjs");
  assert.equal(json.ok, true);

  assert.equal(ws.moduleSource("notes.txt", "").ok, false);
  assert.equal(ws.moduleSource("missing.mjs", "").ok, false);
  assert.equal(ws.moduleSource("../outside.mjs", "").ok, false);
});

test("WASI-created directories/files are upgraded and tagged for the mount policy", async () => {
  const { WORKSPACE_TAG } = await import("@sandbox-workers/core");
  const ws = new Workspace();
  // Simulate what the WASI shim does when a guest calls mkdir/open(O_CREAT):
  // it calls Directory.create_entry_for_path directly on the mounted dir.
  const { entry: dir } = ws.root.create_entry_for_path("guestdir", true);
  assert.ok(dir[WORKSPACE_TAG]);
  const { entry: file } = ws.root.create_entry_for_path(
    "guestdir/guestfile.txt",
    false,
  );
  assert.ok(file[WORKSPACE_TAG]);
  assert.ok(typeof file.updatedAt === "number");
});

test("manifest() lists every directory (sorted, root excluded) and every file's hash", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/sub", "/workspace");
  ws.write("/workspace/top.txt", "/workspace", "hello");
  ws.write("/workspace/sub/nested.txt", "/workspace", "world");
  const manifest = ws.manifest();
  assert.deepEqual(manifest.dirs, ["/workspace/sub"]);
  assert.deepEqual(Object.keys(manifest.files).sort(), [
    "/workspace/sub/nested.txt",
    "/workspace/top.txt",
  ]);
  assert.equal(typeof manifest.files["/workspace/top.txt"], "string");
});

test("serialize() emits directories as {data: null} rows, and load() recreates them", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/empty", "/workspace");
  ws.mkdir("/workspace/sub", "/workspace");
  ws.write("/workspace/sub/f.txt", "/workspace", "hi");
  const rows = ws.serialize();
  const dirRows = rows
    .filter((r) => r.data === null)
    .map((r) => r.path)
    .sort();
  assert.deepEqual(dirRows, ["/workspace/empty", "/workspace/sub"]);
  const fileRows = rows.filter((r) => r.data !== null);
  assert.equal(fileRows.length, 1);

  const restored = Workspace.load(rows);
  assert.deepEqual(restored.exists("/workspace/empty", "/workspace"), {
    exists: true,
  });
  assert.equal(
    restored.stat("/workspace/empty", "/workspace").type,
    "directory",
  );
  assert.equal(
    restored.read("/workspace/sub/f.txt", "/workspace").content,
    "hi",
  );
});

function toBase64(text) {
  let binary = "";
  for (const byte of new TextEncoder().encode(text))
    binary += String.fromCharCode(byte);
  return btoa(binary);
}

test("applySync creates directories then writes files into them, preserving root identity", () => {
  const ws = new Workspace();
  const root = ws.root;
  const result = ws.applySync({
    dirs: ["/workspace/new"],
    files: [
      { path: "/workspace/new/file.txt", data: toBase64("hi"), updatedAt: 5 },
    ],
  });
  assert.deepEqual(result, { missing: [] });
  assert.equal(ws.root, root);
  assert.equal(ws.read("/workspace/new/file.txt", "/workspace").content, "hi");
  assert.equal(ws.stat("/workspace/new/file.txt", "/workspace").updatedAt, 5);
});

test("applySync with an explicit deleted list removes files, and drops directories not in dirs", () => {
  const ws = new Workspace();
  ws.mkdir("/workspace/old", "/workspace");
  ws.write("/workspace/old/stale.txt", "/workspace", "stale");
  ws.mkdir("/workspace/old/nested", "/workspace");
  ws.write("/workspace/keep.txt", "/workspace", "keep");

  const result = ws.applySync({
    dirs: [],
    files: [],
    deleted: ["/workspace/keep.txt"],
  });

  assert.deepEqual(result, { missing: [] });
  assert.deepEqual(ws.exists("/workspace/keep.txt", "/workspace"), {
    exists: false,
  });
  // "/workspace/old" (and its nested subtree) isn't in `dirs: []`, so it's removed too.
  assert.deepEqual(ws.exists("/workspace/old", "/workspace"), {
    exists: false,
  });
  assert.deepEqual(ws.exists("/workspace/old/nested", "/workspace"), {
    exists: false,
  });
});

test("applySync with a manifest deletes files not listed and reports a hash mismatch as missing", () => {
  const ws = new Workspace();
  ws.write("/workspace/a.txt", "/workspace", "one");
  ws.write("/workspace/b.txt", "/workspace", "two");
  const realHash = ws.manifest().files["/workspace/a.txt"];

  const result = ws.applySync({
    dirs: [],
    files: [],
    manifest: {
      "/workspace/a.txt": realHash,
      "/workspace/c.txt": "0000000000000000",
    },
  });

  // b.txt wasn't in the manifest, so it's deleted; a.txt's hash matched, so it's kept.
  assert.deepEqual(ws.exists("/workspace/b.txt", "/workspace"), {
    exists: false,
  });
  assert.equal(ws.read("/workspace/a.txt", "/workspace").content, "one");
  // c.txt is named in the manifest but the mirror never received it -> the
  // interpreter would pull it from the sandbox via getFiles.
  assert.deepEqual(result.missing, ["/workspace/c.txt"]);
});

test("disabled workspace rejects every guest op with EACCES", () => {
  const ws = new Workspace();
  ws.write("/workspace/a.txt", "/workspace", "hello");

  ws.disabled = true;

  const assertEacces = (fn) => {
    assert.throws(
      fn,
      (err) => err instanceof WorkspaceError && err.code === "EACCES",
    );
  };
  assertEacces(() => ws.read("/workspace/a.txt", "/workspace"));
  assertEacces(() => ws.readBytes("/workspace/a.txt", "/workspace"));
  assertEacces(() => ws.write("/workspace/a.txt", "/workspace", "bye"));
  assertEacces(() => ws.mkdir("/workspace/sub", "/workspace"));
  assertEacces(() => ws.list("/workspace", "/workspace"));
  assertEacces(() => ws.delete("/workspace/a.txt", "/workspace"));
  assertEacces(() =>
    ws.rename("/workspace/a.txt", "/workspace/b.txt", "/workspace"),
  );
  assertEacces(() => ws.stat("/workspace/a.txt", "/workspace"));

  // exists() never throws (mirrors Node's existsSync), it just reports false.
  assert.deepEqual(ws.exists("/workspace/a.txt", "/workspace"), {
    exists: false,
  });

  // moduleSource() reports the same "not found" shape as an unknown module.
  assert.deepEqual(ws.moduleSource("./a.txt", "/workspace/entry.js"), {
    ok: false,
  });

  // Non-guest-facing helpers keep working while disabled.
  assert.deepEqual(
    ws.normalize("/workspace/a", "/workspace").absolute,
    "/workspace/a",
  );
  assert.ok(ws.manifest());
  assert.ok(ws.serialize());
  assert.ok(ws.changes());
  const syncResult = ws.applySync({ dirs: [], files: [], manifest: {} });
  assert.deepEqual(syncResult, { missing: [] });
  assert.deepEqual(ws.serialize(), []);

  // Re-enabling restores normal guest access.
  ws.disabled = false;
  ws.write("/workspace/c.txt", "/workspace", "hi");
  assert.equal(ws.read("/workspace/c.txt", "/workspace").content, "hi");
});
