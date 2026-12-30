import wasm from "./engine.wasm";
import archive from "./stdlib.bin";
import build from "./engine-build.json";
import { defineInterpreterRuntime } from "@sandbox-workers/interpreter";
import { createWasmifyEngine } from "@sandbox-workers/interpreter/wasmify";
import { pythonRuntime } from "./metadata.js";
import { pythonDriver } from "../../../engines/python/src/engine.mjs";

const engine = createWasmifyEngine(wasm, archive, pythonRuntime, build.sha256, {
  driver: pythonDriver,
});
const { Worker, Interpreter } = defineInterpreterRuntime(engine);
export { Interpreter };
export default Worker;
