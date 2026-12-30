// Worker envelope and /workspace policy around the portable engine session.
import { ExecutionLimitError } from "../wasi.js";
import {
  initializeWasmify,
  openWasmifySession,
  type WasmifyContext,
  type WasmifyInitializer,
} from "@sandbox-engines/core/wasmify";
export type { WasmifyContext } from "@sandbox-engines/core/wasmify";
import type {
  Engine,
  EngineLimits,
  EngineOutcome,
  SessionInstance,
  SessionOptions,
  SessionOutcome,
  SessionSnapshotSource,
} from "../engine.js";

export { ExecutionLimitError };

const encoder = new TextEncoder();

export interface WasmifySessionDriver extends WasmifyInitializer {
  sessionBoot: string;
  /** One session execute: builds the `__sandbox_session_execute(...)` call, runs it, parses the `{ results, error, cwd }` envelope. */
  sessionExecute(
    ctx: WasmifyContext,
    args: { code: string; cwd: string; envVars: Record<string, string> },
  ): {
    results: EngineOutcome["results"];
    error?: EngineOutcome["error"];
    cwd?: string;
  };
}

export interface WasmifyDriver extends WasmifySessionDriver {
  /** One stateless run (the old runEmbedded body after init): returns `{ results, error? }`. */
  runOnce(
    ctx: WasmifyContext,
    args: { code: string; envVars: Record<string, string> },
  ): { results: EngineOutcome["results"]; error?: EngineOutcome["error"] };
}

function checkResultLimit(results: unknown): void {
  if (encoder.encode(JSON.stringify(results)).length > 65536)
    throw new ExecutionLimitError("Result limit exceeded");
}

export function runWasmify(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  driver: WasmifyDriver,
  payload: { code: string; envVars?: Record<string, string> },
  limits: Pick<EngineLimits, "fuel">,
): EngineOutcome {
  const { ctx, meter, memory } = initializeWasmify(module, archive, driver, {
    fuel: limits.fuel,
    env: payload.envVars,
  });
  const { results, error } = driver.runOnce(ctx, {
    code: payload.code,
    envVars: payload.envVars ?? {},
  });
  checkResultLimit(results);
  return {
    logs: ctx.host.logs,
    results,
    ...(error ? { error } : {}),
    usage: meter.usage(memory),
  };
}

function session(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  driver: WasmifySessionDriver,
  options: SessionOptions,
  fuel: number,
  snapshot?: SessionSnapshotSource,
): SessionInstance {
  const { workspace } = options;
  let cwd = options.cwd;
  const live = openWasmifySession(module, archive, driver, {
    root: workspace.root,
    workspaceDisabled: () => workspace.disabled === true,
    fuel,
    snapshot,
  });
  return {
    get cwd() {
      return cwd;
    },
    get invalid() {
      return live.invalid;
    },
    close: live.close,
    snapshot: live.snapshot,
    canSnapshot: live.canSnapshot,
    execute(payload): SessionOutcome {
      if (live.invalid)
        throw new Error("This session instance has been invalidated");
      try {
        const {
          results,
          error,
          cwd: reportedCwd,
        } = live.execute({ ...payload, cwd });
        // Persist the reported cwd only if it still resolves to a directory
        // under /workspace; otherwise fall back to /workspace, matching the
        // design doc's leniency for an execution that chdir'd outside it.
        // When workspace.disabled is true, workspace.stat() throws EACCES
        // here too, and the catch below's "/workspace" fallback is exactly
        // right (cwd stays reported as /workspace either way).
        try {
          if (reportedCwd) {
            const info = workspace.stat(reportedCwd, "/workspace");
            cwd =
              info.type === "directory"
                ? workspace.normalize(reportedCwd, "/workspace").absolute
                : "/workspace";
          }
        } catch {
          cwd = "/workspace";
        }
        checkResultLimit(results);
        return {
          logs: live.logs,
          results,
          ...(error ? { error } : {}),
          cwd,
          usage: live.usage(),
        };
      } catch (err) {
        live.close();
        const limited = err instanceof ExecutionLimitError;
        let usage;
        try {
          usage = live.usage();
        } catch {
          usage = {
            fuelConsumed: fuel,
            fuelLimit: fuel,
            memoryBytes: live.snapshot().memory.buffer.byteLength,
          };
        }
        return {
          logs: live.logs,
          results: [],
          error: {
            name: limited ? "ExecutionLimitError" : "EngineError",
            message:
              err instanceof Error
                ? err.message.slice(0, 2048)
                : "Execution failed",
            traceback: [],
          },
          cwd,
          usage,
        };
      }
    },
  };
}

export function bootWasmifySession(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  driver: WasmifySessionDriver,
  options: SessionOptions,
  limits: Pick<EngineLimits, "fuel">,
): SessionInstance {
  return session(module, archive, driver, options, limits.fuel);
}

export function restoreWasmifySession(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  driver: WasmifySessionDriver,
  options: SessionOptions,
  snapshot: SessionSnapshotSource,
  limits: Pick<EngineLimits, "fuel">,
): SessionInstance {
  return session(module, archive, driver, options, limits.fuel, snapshot);
}

/** Bind a portable driver to the Worker protocol and its persistent workspace. */
export function createWasmifyEngine(
  wasm: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  runtime: { id: string; engine: string; limits: EngineLimits },
  build: string,
  adapter:
    | { driver: WasmifyDriver }
    | { driver: WasmifySessionDriver; run: Engine["run"] },
): Engine {
  const { limits } = runtime;
  return {
    language: runtime.id,
    engineName: runtime.engine,
    build,
    limits,
    run:
      "run" in adapter
        ? adapter.run
        : (payload) =>
            runWasmify(wasm, archive, adapter.driver, payload, limits),
    sessions: {
      boot: (options) =>
        session(wasm, archive, adapter.driver, options, limits.fuel),
      restore: (options, snapshot) =>
        session(wasm, archive, adapter.driver, options, limits.fuel, snapshot),
    },
  };
}
