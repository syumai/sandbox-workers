import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { InterpreterWorker } from "../../packages/workers/interpreter/src/worker.ts";

vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));

function worker(executeInContext) {
  return Object.assign(new InterpreterWorker(), {
    engine: { sessions: {} },
    env: {
      INTERPRETER: {
        idFromName: (key) => key,
        get: () => ({ executeInContext }),
      },
    },
  });
}

test("Worker keeps the workspace callback live until the forwarded RPC settles", async () => {
  const dispose = vi.fn();
  const getFiles = Object.assign(() => ["data"], { [Symbol.dispose]: dispose });
  const runtime = worker(async (_key, _args, pull) => {
    await Promise.resolve();
    assert.equal(dispose.mock.calls.length, 0);
    assert.deepEqual(await pull(["/workspace/file"]), ["data"]);
    return { ok: true };
  });
  assert.deepEqual(await runtime.executeInContext("key", {}, getFiles), {
    ok: true,
  });
  assert.equal(dispose.mock.calls.length, 1);
});

test("Worker releases unused workspace callbacks on failure", async () => {
  const dispose = vi.fn();
  const getFiles = Object.assign(() => [], { [Symbol.dispose]: dispose });
  const runtime = worker(async () => {
    throw new Error("RPC failed");
  });
  await assert.rejects(
    runtime.executeInContext("key", {}, getFiles),
    /RPC failed/,
  );
  assert.equal(dispose.mock.calls.length, 1);
});

test("Worker releases a callback even when validation prevents forwarding", async () => {
  const dispose = vi.fn();
  const runtime = worker(assert.fail);
  const result = await runtime.executeInContext(
    "invalid/key",
    {},
    Object.assign(() => [], { [Symbol.dispose]: dispose }),
  );
  assert.equal(result.status, 400);
  assert.equal(dispose.mock.calls.length, 1);
});

test("Worker accepts a local callback without a disposer", async () => {
  const runtime = worker(async () => ({ ok: true }));
  assert.deepEqual(await runtime.executeInContext("key", {}, () => []), {
    ok: true,
  });
});
