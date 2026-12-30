import wasm from "./engine.wasm";
import archive from "./stdlib.bin";
import build from "./engine-build.json";
import { defineInterpreterRuntime } from "@sandbox-workers/interpreter";
import { createWasmifyEngine } from "@sandbox-workers/interpreter/wasmify";
import { rubyRuntime } from "./metadata.js";
import { rubyDriver } from "../../../engines/ruby/src/engine.mjs";

const engine = createWasmifyEngine(wasm, archive, rubyRuntime, build.sha256, {
  driver: rubyDriver,
});
const { Worker, Interpreter } = defineInterpreterRuntime(engine);
export { Interpreter };
export default Worker;
