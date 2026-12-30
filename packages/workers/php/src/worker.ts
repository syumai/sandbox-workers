import wasm from "./engine.wasm";
import build from "./engine-build.json";
import { defineInterpreterRuntime } from "@sandbox-workers/interpreter";
import { createWasmifyEngine } from "@sandbox-workers/interpreter/wasmify";
import { phpRuntime } from "./metadata.js";
import { phpDriver, runPHP } from "../../../engines/php/src/engine.mjs";

const engine = createWasmifyEngine(wasm, null, phpRuntime, build.sha256, {
  driver: phpDriver,
  run: (payload) => runPHP(wasm, payload, phpRuntime.limits),
});
const { Worker, Interpreter } = defineInterpreterRuntime(engine);
export { Interpreter };
export default Worker;
