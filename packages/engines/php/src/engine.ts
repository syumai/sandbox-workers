import type { ExecutionLimits } from "@sandbox-engines/core";
import type { MessageField } from "@sandbox-engines/core/protobuf";
import type { WasmifyContext } from "@sandbox-engines/core/wasmify";
import type { Payload } from "../../shared/result.js";
import { openWasmifySession } from "@sandbox-engines/core/wasmify";
import { WorkspaceDirectory, WorkspaceFile } from "@sandbox-engines/core/files";
import { ExecutionLimitError } from "@sandbox-engines/core/wasi";
import { invoke, ResponseLimitError } from "@sandbox-engines/core/protobuf";
import { boot, driver, scriptHelper } from "./driver.js";

type PHPLimits = Pick<ExecutionLimits, "fuel"> &
  Partial<Pick<ExecutionLimits, "outputBytes" | "outputChunks">>;

function stop(message: string): never {
  throw new ExecutionLimitError(message);
}

// WASI files live on the host heap. Charge writes (including holes) before
// the shim allocates, even when a file is later truncated or deleted.
function temporaryDirectory() {
  let entries = 0,
    bytes = 0;
  function limitDirectory(dir: WorkspaceDirectory) {
    const create = dir.create_entry_for_path.bind(dir);
    dir.create_entry_for_path = (path, isDir) => {
      const result = create(path, isDir);
      if (result.entry) {
        if (++entries > 512) stop("Filesystem limit exceeded");
        if (result.entry instanceof WorkspaceDirectory)
          limitDirectory(result.entry);
        else if (result.entry instanceof WorkspaceFile) limitFile(result.entry);
      }
      return result;
    };
    return dir;
  }
  function limitFile(file: WorkspaceFile) {
    const open = file.path_open.bind(file);
    file.path_open = (...args) => {
      const result = open(...args);
      const fd = result.fd_obj;
      if (!fd) return result;
      const write = fd.fd_write.bind(fd);
      fd.fd_write = (data) => {
        bytes +=
          data.length + Math.max(0, Number(fd.file_pos) - file.data.length);
        if (bytes > 2097152) stop("Filesystem limit exceeded");
        return write(data);
      };
      return result;
    };
  }
  const root = limitDirectory(new WorkspaceDirectory(new Map()));
  return {
    root,
    reset() {
      root.contents.clear();
      entries = 0;
      bytes = 0;
    },
  };
}

// php-wasm's Wasmify service exposes php_new, php_eval and php_close.
// Only successful evaluations and parse errors leave the handle usable.
function call(ctx: WasmifyContext, source?: string, expectResult = false) {
  const closing = source === undefined;
  const fields: MessageField[] = [[1, ctx.handle]];
  if (!closing) fields.push([2, source]);
  let response;
  try {
    response = invoke(
      ctx.instance,
      closing ? "w_0_0" : "w_0_1",
      fields,
    )[1] as Uint8Array;
  } catch (error) {
    if (error instanceof ResponseLimitError) stop("Output limit exceeded");
    throw error;
  }
  const header = new DataView(
    response.buffer,
    response.byteOffset,
    response.length,
  );
  const status = header.getUint32(0, true);
  const size = header.getUint32(4, true);
  if (status === 3) stop("Output limit exceeded");
  if (size > response.length - 8) throw new Error("Invalid PHP output");
  if (closing || (status !== 0 && status !== 2)) ctx.invalid = true;
  const stdout = response.subarray(8, 8 + size);
  const decoder = new TextDecoder();
  const split = expectResult && status === 0 ? stdout.lastIndexOf(0) : -1;
  ctx.host.capture(
    "log",
    decoder.decode(split < 0 ? stdout : stdout.subarray(0, split)),
  );
  ctx.host.capture("error", decoder.decode(response.subarray(8 + size)));
  if (
    status &&
    ctx.host.logs.stderr.some((line) =>
      /Allowed memory size .*exhausted|PHP Fatal error: +Out of memory/.test(
        line,
      ),
    )
  )
    stop("Memory limit exceeded");
  if (status && status !== 256) {
    const message =
      ctx.host.logs.stderr.join("\n") ||
      "PHP exited with status " + (status >= 256 ? status - 256 : status);
    return { error: { name: "PHPError", message, traceback: [] } };
  }
  if (split < 0) return {};
  const json = stdout.subarray(split + 1);
  if (json.length > 65536) stop("Result limit exceeded");
  return JSON.parse(decoder.decode(json));
}

function evaluate(ctx: WasmifyContext, source: string) {
  const { error } = call(ctx, source);
  if (error) throw new Error(error.message);
  return "";
}

function execute(ctx: WasmifyContext, payload: Payload) {
  const result = call(ctx, driver(payload), true);
  if (payload.once && !ctx.invalid) {
    const end = call(ctx);
    if (end.error) return { results: [], error: end.error };
  }
  const logs = ctx.host.logs;
  if (logs.stdout.length + logs.stderr.length > (payload.outputChunks ?? 200))
    stop("Output limit exceeded");
  const { value, cwd, name, message, error } = result;
  if (error || name)
    return {
      cwd,
      results: [],
      error: error ?? { name, message, traceback: [] },
    };
  const results =
    value == null
      ? []
      : [
          payload.direct || typeof value === "object"
            ? { json: value }
            : { text: String(value) },
        ];
  return { cwd, results };
}

export const phpDriver = {
  initMethod: "w_0_2",
  initFields: [],
  sessionBoot: boot("/workspace"),
  evaluate,
  sessionExecute: execute,
  afterRestore(ctx: WasmifyContext) {
    evaluate(ctx, scriptHelper);
  },
};

export function createPHP(module: WebAssembly.Module, limits: PHPLimits) {
  const tmp = temporaryDirectory();
  const session = openWasmifySession(
    module,
    null,
    { ...phpDriver, sessionBoot: boot("/tmp") },
    {
      fuel: limits.fuel,
      root: tmp.root,
      workspacePath: "/tmp",
      outputBytes: limits.outputBytes,
      outputChunks: limits.outputChunks,
    },
  );
  return (payload: Payload) => {
    tmp.reset();
    const { results, error } = session.execute(
      { ...payload, outputChunks: limits.outputChunks },
      !payload.once,
    );
    return {
      results,
      ...(error ? { error } : {}),
      logs: session.logs,
      usage: session.usage(),
      ...(payload.direct
        ? { output: session.output, invalid: session.invalid }
        : {}),
    };
  };
}

export function runPHP(
  module: WebAssembly.Module,
  payload: Payload,
  limits: PHPLimits,
) {
  return createPHP(module, limits)({ ...payload, once: true });
}
