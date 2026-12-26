import { pythonDriver } from "../../../packages/python/src/engine.mjs";
import { pythonRuntime } from "../../../packages/python/src/metadata.ts";
import { createWasi, budget } from "@sandbox-engines/core/wasi";
import { invoke } from "@sandbox-engines/core/protobuf";
import { executionLimits, managedSandbox } from "@sandbox-engines/core/sandbox";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export function instantiate(module, archive, options = {}) {
  checkOptions(options, { mounts: true, cwd: true });
  const limits = executionLimits(pythonRuntime.limits.fuel, options.limits);
  const meter = budget(limits.fuel);
  const envVars = { ...options.env };
  const host = createWasi(module, archive, meter, {}, null, {
    mounts: options.mounts,
    outputBytes: limits.outputBytes,
    outputChunks: limits.outputChunks,
  });
  const instance = new WebAssembly.Instance(module, host.imports);
  host.wasi.initialize(instance);
  instance.exports.wasm_init();
  const handle = invoke(instance, pythonDriver.initMethod, [[1, "/stdlib"]])[1];
  if (!handle) throw new Error("Interpreter initialization failed");
  const ctx = { instance, handle, host };
  pythonDriver.evaluate(ctx, pythonDriver.sessionBoot);
  let cwd = options.cwd ?? "/";
  if (options.cwd !== undefined) {
    if (!cwd.startsWith("/") || cwd.includes("\0"))
      throw new Error("Invalid cwd");
    pythonDriver.evaluate(
      ctx,
      `__sandbox_os.chdir(${JSON.stringify(cwd)})\n__sandbox_sys.path.insert(0, __sandbox_os.getcwd())\nNone`,
    );
  }
  return managedSandbox(true, limits, (code) => {
    host.resetLogs();
    meter.reset(limits.fuel);
    const outcome = pythonDriver.sessionExecute(ctx, {
      code,
      cwd,
      envVars,
      direct: true,
    });
    cwd = outcome.cwd;
    return evaluation(outcome, limits, host.output);
  });
}
