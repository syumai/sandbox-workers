import { executionLimits, managedSandbox } from "@sandbox-engines/core/sandbox";
import { createWasi, budget } from "@sandbox-engines/core/wasi";
import { invoke } from "@sandbox-engines/core/protobuf";
import { rubyDriver } from "../../../packages/ruby/src/engine.mjs";
import { rubyRuntime } from "../../../packages/ruby/src/metadata.ts";
import { evaluation, checkOptions } from "../../shared/result.mjs";

export function instantiate(module, archive, options = {}) {
  checkOptions(options);
  const limits = executionLimits(rubyRuntime.limits.fuel, options.limits);
  const meter = budget(rubyRuntime.limits.fuel);
  const host = createWasi(module, archive, meter, {}, null, {
    outputBytes: limits.outputBytes,
    outputChunks: limits.outputChunks,
  });
  const instance = new WebAssembly.Instance(module, host.imports);
  host.wasi.initialize(instance);
  instance.exports.wasm_init();
  const handle = invoke(instance, rubyDriver.initMethod, [])[1];
  if (!handle) throw new Error("Ruby initialization failed");
  const ctx = { instance, host, handle };
  rubyDriver.evaluate(ctx, rubyDriver.sessionBoot);
  const envVars = { ...options.env };
  return managedSandbox(true, limits, (code) => {
    meter.reset(limits.fuel);
    host.resetLogs();
    const outcome = rubyDriver.sessionExecute(ctx, {
      code,
      envVars,
      direct: true,
    });
    return evaluation(outcome, limits, host.output);
  });
}
