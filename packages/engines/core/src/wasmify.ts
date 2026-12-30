import {
  budget,
  createWasi,
  hasOpenGuestFds,
  type CreateWasiOptions,
  type WasiHost,
} from "./wasi.js";
import { memoryPageCount, writePage } from "./snapshot.js";
import { invoke, invoke64 } from "./protobuf.js";
import type { Directory } from "@bjorn3/browser_wasi_shim";

/**
 * The state a `WasmifyDriver` method needs to talk to one embedded
 * interpreter instance: the Wasm instance itself, the interpreter handle
 * `driver.initMethod` produced, and the WASI host (for `host.capture()` and
 * `host.logs`).
 */
export interface WasmifyContext {
  instance: WebAssembly.Instance;
  handle: bigint;
  host: WasiHost;
  /** Set when a guest terminates its own handle, e.g. PHP exit(). */
  invalid?: boolean;
}

/**
 * The language-specific half of an embedded ("wasmify") interpreter: what
 * `runWasmify`/`bootWasmifySession`/`restoreWasmifySession` need to drive
 * the Python, Perl, Ruby or PHP Wasm build. No host wiring (WASI, fuel, snapshot
 * replay) lives here -- that's all in this module, shared.
 */
export interface WasmifyInitializer {
  /** Use the wasmify v0.7.3 memory64 WASI and response layouts (Perl). */
  memory64?: boolean;
  /** Method and arguments for creating a handle. PHP and Ruby take no stdlib path. */
  initMethod: string;
  initFields?: import("./protobuf.js").MessageField[];
  /** Script evaluated once after init when booting a session (PYTHON_SESSION_BOOT / the Perl session boot sub). */
  sessionBoot?: string;
  /**
   * Runs `code` inside the interpreter; captures stdout/stderr into `host`;
   * throws on an interpreter-level failure; returns the driver's string
   * result. Used to run `sessionBoot` (and, e.g., Python's post-restore
   * `afterRestore` hook).
   */
  evaluate(ctx: WasmifyContext, code: string): string;
  /** Optional hook after a restore (Python's random.seed() + path_importer_cache pop). */
  afterRestore?(ctx: WasmifyContext): void;
}

export interface SnapshotSource {
  handle: bigint;
  memoryPages: number;
  readPage(page: number): Uint8Array | undefined;
}

interface HostOptions extends CreateWasiOptions {
  fuel: number;
  initialFuel?: number;
  env?: Record<string, string>;
  root?: Directory;
  snapshot?: SnapshotSource;
}

export function initializeWasmify(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  driver: WasmifyInitializer,
  options: HostOptions,
) {
  const { snapshot, root, env, initialFuel, fuel, ...wasi } = options;
  const meter = budget(initialFuel ?? fuel);
  const host = createWasi(module, archive, meter, env, root, {
    ...wasi,
    memory64: driver.memory64,
  });
  const instance = new WebAssembly.Instance(module, host.imports);
  const memory = instance.exports.memory as WebAssembly.Memory;
  let handle: bigint;
  if (snapshot) {
    // Replay the original handle and pages without running guest initialization.
    host.wasi.inst = instance as typeof host.wasi.inst;
    handle = snapshot.handle;
    const delta = snapshot.memoryPages - memoryPageCount(memory);
    if (delta > 0) {
      if (driver.memory64)
        (memory.grow as unknown as (n: bigint) => void)(BigInt(delta));
      else memory.grow(delta);
    }
    for (let page = 0; page < snapshot.memoryPages; page++) {
      const data = snapshot.readPage(page);
      if (data) writePage(memory, page, data);
    }
  } else {
    host.wasi.initialize(
      instance as Parameters<typeof host.wasi.initialize>[0],
    );
    (instance.exports.wasm_init as () => void)();
    handle = (driver.memory64 ? invoke64 : invoke)(
      instance,
      driver.initMethod,
      driver.initFields ?? [[1, "/stdlib"]],
    )[1] as bigint;
    if (!handle) throw new Error("Interpreter initialization failed");
  }
  const ctx: WasmifyContext = { instance, handle, host };
  return { ctx, meter, memory };
}

/** Shared live interpreter for direct evaluation and durable code contexts. */
export function openWasmifySession<Input, Output>(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array | null,
  driver: WasmifyInitializer & {
    sessionExecute(ctx: WasmifyContext, input: Input): Output;
  },
  options: HostOptions & { afterBoot?: (ctx: WasmifyContext) => void },
) {
  const { ctx, meter, memory } = initializeWasmify(
    module,
    archive,
    driver,
    options,
  );
  if (options.snapshot) driver.afterRestore?.(ctx);
  else {
    if (driver.sessionBoot) driver.evaluate(ctx, driver.sessionBoot);
    options.afterBoot?.(ctx);
  }
  const fuel = options.fuel;
  return {
    get invalid() {
      return !!ctx.invalid;
    },
    close: () => {
      ctx.invalid = true;
    },
    get logs() {
      return ctx.host.logs;
    },
    get output() {
      return ctx.host.output;
    },
    usage: () => meter.usage(memory),
    canSnapshot: () => !ctx.invalid && !hasOpenGuestFds(ctx.host),
    snapshot: () => ({ handle: ctx.handle, extra: {}, memory }),
    execute(input: Input, resetFuel = true) {
      if (ctx.invalid)
        throw new Error("This session instance has been invalidated");
      if (resetFuel) meter.reset(fuel);
      ctx.host.resetLogs();
      try {
        return driver.sessionExecute(ctx, input);
      } catch (error) {
        ctx.invalid = true;
        throw error;
      }
    },
  };
}
