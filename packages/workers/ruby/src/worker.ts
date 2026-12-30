import wasm from "./engine.wasm";
import archive from "./stdlib.bin";
import build from "./engine-build.json";
import {
  defineInterpreterRuntime,
  type Engine,
} from "@sandbox-workers/interpreter";
import {
  runWasmify,
  bootWasmifySession,
  restoreWasmifySession,
} from "@sandbox-workers/interpreter/wasmify";
import { rubyRuntime } from "./metadata.js";
import { rubyDriver } from "./engine.mjs";

const engine: Engine = {
  language: rubyRuntime.id,
  engineName: rubyRuntime.engine,
  build: build.sha256,
  limits: rubyRuntime.limits,
  run: (payload) =>
    runWasmify(wasm, archive, rubyDriver, payload, rubyRuntime.limits),
  sessions: {
    boot: (options) =>
      bootWasmifySession(
        wasm,
        archive,
        rubyDriver,
        options,
        rubyRuntime.limits,
      ),
    restore: (options, snapshot) =>
      restoreWasmifySession(
        wasm,
        archive,
        rubyDriver,
        options,
        snapshot,
        rubyRuntime.limits,
      ),
  },
};

const { Worker, Interpreter } = defineInterpreterRuntime(engine);
export { Interpreter };
export default Worker;
