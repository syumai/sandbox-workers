import wasm from "./engine.wasm";
import build from "./engine-build.json";
import {
  defineInterpreterRuntime,
  type Engine,
} from "@sandbox-workers/interpreter";
import { phpRuntime } from "./metadata.js";
import {
  bootWasmifySession,
  restoreWasmifySession,
} from "@sandbox-workers/interpreter/wasmify";
import { phpDriver, runPHP } from "./engine.mjs";

const engine: Engine = {
  language: phpRuntime.id,
  engineName: phpRuntime.engine,
  build: build.sha256,
  limits: phpRuntime.limits,
  run: (payload) => runPHP(wasm, payload, phpRuntime.limits),
  sessions: {
    boot: (options) =>
      bootWasmifySession(wasm, null, phpDriver, options, phpRuntime.limits),
    restore: (options, snapshot) =>
      restoreWasmifySession(
        wasm,
        null,
        phpDriver,
        options,
        snapshot,
        phpRuntime.limits,
      ),
  },
};
const { Worker, Interpreter } = defineInterpreterRuntime(engine);
export { Interpreter };
export default Worker;
