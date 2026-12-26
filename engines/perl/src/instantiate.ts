import {
  ExecutionLimitError,
  type Sandbox,
  type SandboxOptions,
  type ExecutionLimits,
} from "@sandbox-engines/core";
import { createWasi, budget } from "@sandbox-engines/core/wasi";
import { invoke64 } from "@sandbox-engines/core/protobuf";
import { invokePerlRaw } from "./driver.js";

const encoder = new TextEncoder();
const defaults: ExecutionLimits = {
  fuel: 10_000_000,
  codeBytes: 65536,
  outputBytes: 32768,
  outputChunks: 200,
  resultBytes: 65536,
  interpreterResponseBytes: 131072,
};
function start(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array,
  options: SandboxOptions,
  limits: ExecutionLimits,
) {
  const meter = budget(limits.fuel);
  const host = createWasi(module, archive, meter, options.env, null, {
    memory64: true,
    mounts: options.mounts,
    outputBytes: limits.outputBytes,
    outputChunks: limits.outputChunks,
  });
  const instance = new WebAssembly.Instance(module, host.imports);
  host.wasi.initialize(instance as Parameters<typeof host.wasi.initialize>[0]);
  (instance.exports.wasm_init as () => void)();
  const handle = invoke64(instance, "w_0_16", [[1, "/stdlib"]])[1];
  if (!handle || typeof handle !== "bigint")
    throw new Error("Interpreter initialization failed");
  if (options.cwd !== undefined) {
    if (!options.cwd.startsWith("/") || options.cwd.includes("\0"))
      throw new Error("Invalid cwd");
    const hex = Array.from(encoder.encode(options.cwd), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const result = invokePerlRaw(
      instance,
      handle,
      `chdir(pack("H*", "${hex}")) or die "Invalid cwd"; "ok"`,
    );
    if (!result.ok) throw new Error(result.error);
  }
  return { meter, host, instance, handle };
}

export function instantiate(
  module: WebAssembly.Module,
  archive: ArrayBuffer | Uint8Array,
  options: SandboxOptions = {},
): Sandbox {
  const limits = { ...defaults, ...options.limits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new RangeError("Invalid limit: " + key);
  }
  let state: ReturnType<typeof start> | undefined = start(
    module,
    archive,
    options,
    limits,
  );
  function close() {
    state = undefined;
  }
  return {
    get invalid() {
      return !state;
    },
    close,
    [Symbol.dispose]: close,
    async [Symbol.asyncDispose]() {
      close();
    },
    async evaluate(code) {
      if (!state) throw new Error("Sandbox closed or invalid");
      if (encoder.encode(code).length > limits.codeBytes)
        throw new ExecutionLimitError("Code limit exceeded");
      const { meter, host, instance, handle } = state;
      meter.reset(limits.fuel);
      host.resetLogs();
      try {
        const result = invokePerlRaw(
          instance,
          handle,
          code,
          limits.interpreterResponseBytes,
        );
        if (result.stdout) host.capture("log", result.stdout);
        if (result.stderr) host.capture("error", result.stderr);
        const value = result.ok ? result.value : result.error;
        if (encoder.encode(String(value ?? "")).length > limits.resultBytes)
          throw new ExecutionLimitError("Result limit exceeded");
        if (result.ok) return result;
        return {
          ...result,
          error: { name: "PerlError", message: result.error },
        };
      } catch (error) {
        close();
        throw error;
      }
    },
  };
}
