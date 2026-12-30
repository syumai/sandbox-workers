import { zipSync } from "fflate";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import {
  budget,
  createWasi,
  ExecutionLimitError,
} from "@sandbox-workers/interpreter/wasi";
import {
  Workspace,
  ExecutionLimitError as ClientLimitError,
} from "@sandbox-workers/core";

const empty = new WebAssembly.Module(
  new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]),
);
function host(mounts, workspace = null) {
  return createWasi(empty, null, budget(), {}, workspace, {
    mounts,
    outputBytes: 4,
    outputChunks: 2,
  });
}
const mount = { readonly: true, files: { "lib/test": new Uint8Array([1]) } };

test("extra mounts preserve existing workspace descriptors", () => {
  const workspace = new Workspace();
  const h = host({ "/app": mount }, workspace.root);
  assert.equal(h.wasi.fds[5].dir, workspace.root);
  assert.equal(h.fdBase, 7);
  assert.equal(
    h.wasi.fds[6].dir.contents.get("lib").contents.get("test").readonly,
    true,
  );
});

test("mounts validate paths, conflicting entries and access mode", () => {
  for (const name of [
    "/dev",
    "/stdlib",
    "/workspace",
    "/app/sub",
    "app",
    "/..",
  ])
    assert.throws(() => host({ [name]: mount }), /mount path/);
  for (const file of [
    "../escape",
    "/abs",
    "a//b",
    "./bad",
    "a/../b",
    "bad\0name",
  ])
    assert.throws(
      () =>
        host({
          "/app": { readonly: true, files: { [file]: new Uint8Array() } },
        }),
      /file path/,
    );
  assert.throws(
    () => host({ "/app": { ...mount, readonly: false } }),
    /read-only/,
  );
  assert.throws(
    () =>
      host({
        "/app": {
          readonly: true,
          files: { ...mount.files, lib: new Uint8Array() },
        },
      }),
    /conflict/,
  );
});

test("WASI enforces per-evaluation byte and chunk limits with shared error identity", () => {
  assert.equal(ClientLimitError, ExecutionLimitError);
  const h = host({});
  h.capture("log", "🍀");
  assert.throws(() => h.capture("error", "x"), ExecutionLimitError);
  h.resetLogs();
  h.capture("log", "a");
  h.capture("error", "b");
  assert.throws(() => h.capture("log", "c"), ExecutionLimitError);
});

test("cached stdlibs isolate archives, file contents, directories and offsets", () => {
  const archive = (value) =>
    zipSync({ "lib/module": Uint8Array.of(value, 42) });
  const a = archive(1);
  const b = archive(2);
  const library = (bytes) =>
    createWasi(empty, bytes, budget()).wasi.fds[3].dir.contents.get("lib")
      ?.contents;
  const first = library(a);
  const second = library(a);
  const open = (entries) => entries.get("module").path_open(0, 0n, 0).fd_obj;
  const reader = open(first);
  assert.deepEqual(reader.fd_read(1).data, Uint8Array.of(1));
  assert.deepEqual(open(second).fd_read(2).data, Uint8Array.of(1, 42));
  assert.deepEqual(reader.fd_read(1).data, Uint8Array.of(42));
  assert.notEqual(reader.fd_write(Uint8Array.of(9)).ret, 0);
  first.get("module").data.fill(0);
  first.clear();
  assert.deepEqual(second.get("module").data, Uint8Array.of(1, 42));
  assert.deepEqual(library(b).get("module").data, Uint8Array.of(2, 42));
  assert.deepEqual(library(a).get("module").data, Uint8Array.of(1, 42));
  assert.equal(library(null), undefined);
});
