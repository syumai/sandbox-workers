import { WorkspaceDirectory } from "@sandbox-engines/core/files";
import {
  budget,
  createWasi,
  ExecutionLimitError,
} from "@sandbox-engines/core/wasi";
import { invoke, ResponseLimitError } from "@sandbox-engines/core/protobuf";
import { driver } from "./driver.mjs";

function stop(message) {
  throw new ExecutionLimitError(message);
}

// WASI files live on the host heap. Charge writes (including holes) before
// the shim allocates, even when a file is later truncated or deleted.
function temporaryDirectory() {
  let entries = 0,
    bytes = 0;
  function limitDirectory(dir) {
    const create = dir.create_entry_for_path.bind(dir);
    dir.create_entry_for_path = (path, isDir) => {
      const result = create(path, isDir);
      if (result.entry) {
        if (++entries > 512) stop("Filesystem limit exceeded");
        if (isDir) limitDirectory(result.entry);
        else limitFile(result.entry);
      }
      return result;
    };
    return dir;
  }
  function limitFile(file) {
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
  return limitDirectory(new WorkspaceDirectory(new Map()));
}

export function runPHP(module, payload, limits) {
  const meter = budget(limits.fuel);
  const tmp = temporaryDirectory();
  const host = createWasi(module, null, meter, payload.envVars, tmp, {
    workspacePath: "/tmp",
    outputBytes: limits.outputBytes,
    outputChunks: limits.outputChunks,
  });
  const instance = new WebAssembly.Instance(module, host.imports);
  host.wasi.initialize(instance);
  instance.exports.wasm_init();
  // The upstream reactor can return up to 8 MiB of stdout and stderr.
  // Wasmify rejects large messages before copying them to the host heap.
  let response;
  try {
    response = invoke(instance, "w_0_0", [[1, driver(payload.code)]])[1];
  } catch (error) {
    if (error instanceof ResponseLimitError) stop("Output limit exceeded");
    throw error;
  }
  const usage = meter.usage(instance.exports.memory);
  // php-wasm/document.c returns two little-endian words and raw output.
  const header = new DataView(
    response.buffer,
    response.byteOffset,
    response.length,
  );
  const status = header.getUint32(0, true);
  const size = header.getUint32(4, true);
  if (status === 3 || response.length - 8 > (limits.outputBytes ?? 32768))
    stop("Output limit exceeded");
  if (size > response.length - 8) throw new Error("Invalid PHP output");
  const decoder = new TextDecoder();
  host.capture("log", decoder.decode(response.subarray(8, 8 + size)));
  host.capture("error", decoder.decode(response.subarray(8 + size)));
  const logs = host.logs;
  const direct = payload.direct ? { output: host.output } : {};
  if (logs.stdout.length + logs.stderr.length > (limits.outputChunks ?? 200))
    stop("Output limit exceeded");
  const failure = (name, message) => ({
    ...direct,
    usage,
    logs,
    results: [],
    error: { name, message, traceback: [] },
  });
  if (
    status &&
    logs.stderr.some(
      (line) =>
        (line.includes("Allowed memory size") && line.includes("exhausted")) ||
        line.includes("PHP Fatal error:  Out of memory"),
    )
  )
    stop("Memory limit exceeded");
  if (status)
    return failure(
      "PHPError",
      logs.stderr.join("\n") || "PHP exited with status " + status,
    );
  const file = tmp.contents.get("result.json");
  if (!file) return { ...direct, usage, logs, results: [] };
  if (!file.data || file.data.length > 65536) stop("Result limit exceeded");
  const result = JSON.parse(decoder.decode(file.data));
  if (typeof result?.name === "string" && typeof result.message === "string")
    return failure(result.name, result.message);
  const value = result?.value;
  const results =
    value == null
      ? []
      : [
          payload.direct || typeof value === "object"
            ? { json: value }
            : { text: String(value) },
        ];
  return { ...direct, usage, logs, results };
}
