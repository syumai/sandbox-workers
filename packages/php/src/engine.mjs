import createPHP from "../../../engine/.build/languages/php-loader.mjs";
import { budget, ExecutionLimitError } from "@sandbox-engines/core/wasi";
import { driver } from "./driver.mjs";

const ini = [
  "display_errors=0",
  "log_errors=1",
  "html_errors=0",
  "memory_limit=48M",
  "allow_url_fopen=0",
  "allow_url_include=0",
  "open_basedir=/tmp",
  "enable_dl=0",
  "variables_order=EGPCS",
  "disable_functions=exec,shell_exec,passthru,system,popen,proc_open,pcntl_exec,dl,fsockopen,pfsockopen,stream_socket_client,stream_socket_server,mail,sleep,usleep,time_nanosleep,time_sleep_until",
].join("\n");

function lines(value) {
  if (!value) return [];
  const parts = value.split("\n");
  if (!parts.at(-1)) parts.pop();
  return parts;
}

export function runPHP(module, payload, limits) {
  const meter = budget(limits.fuel);
  const maxOutput = limits.outputBytes ?? 32768;
  let memory, violation;
  let files = 0,
    allocated = 0,
    output = 0;
  function stop(message) {
    violation = new ExecutionLimitError(message);
    throw violation;
  }
  // PHP's virtual files are allocated by Emscripten on the JS heap.
  function allocate(size) {
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      (allocated += size) > 2_097_152
    )
      stop("Filesystem limit exceeded");
  }
  const runtime = createPHP("WEB", {
    ENV: payload.envVars ?? {},
    print() {},
    printErr() {},
    allocate,
    allocateNode() {
      if (++files > 512) stop("Filesystem limit exceeded");
    },
    writeFile(node, position, length) {
      const name = node.name;
      if (name === "stdout" || name === "stderr") {
        if ((output += length) > maxOutput) stop("Output limit exceeded");
      }
      if (name === "result.json" && position + length > 65536)
        stop("Result limit exceeded");
      // A seek past EOF also allocates the hole in MEMFS.
      allocate(length + Math.max(0, position - node.usedBytes));
      if (position + length > 2_097_152) stop("Filesystem limit exceeded");
    },
    instantiate(imports) {
      imports.sandbox = { tick: meter.tick };
      const { exports } = new WebAssembly.Instance(module, imports);
      memory = Object.values(exports).find(
        (x) => x instanceof WebAssembly.Memory,
      );
      return exports;
    },
  });
  const set = (key, value) =>
    runtime.ccall("wasm_set_" + key, null, ["string"], [value]);
  set("phpini_entries", ini);
  runtime.ccall("php_wasm_init", null, [], []);
  set("path_translated", "/tmp/index.php");
  set("request_uri", "/");
  set("request_method", "GET");
  set("request_host", "localhost");
  set("php_code", driver(payload.code));
  const status = runtime.ccall("wasm_sapi_handle_request", "number", [], []);
  if (violation) throw violation;
  const usage = meter.usage(memory);
  function read(name, max) {
    const path = "/tmp/" + name;
    const file = runtime.FS.lstat(path);
    if (!runtime.FS.isFile(file.mode) || file.size > max)
      stop("Invalid PHP output file");
    return runtime.FS.readFile(path, { encoding: "utf8" });
  }
  const streams = {
    stdout: read("stdout", maxOutput),
    stderr: read("stderr", maxOutput),
  };
  const logs = { stdout: lines(streams.stdout), stderr: lines(streams.stderr) };
  const direct = payload.direct ? { output: streams } : {};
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
        line.includes("Allowed memory size") && line.includes("exhausted"),
    )
  )
    stop("Memory limit exceeded");
  if (status)
    return failure(
      "PHPError",
      logs.stderr.join("\n") || "PHP exited with status " + status,
    );
  if (!runtime.FS.analyzePath("/tmp/result.json").exists)
    return { ...direct, usage, logs, results: [] };
  const result = JSON.parse(read("result.json", 65536));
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
