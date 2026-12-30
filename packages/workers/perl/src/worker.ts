import wasm from "./engine.wasm";
import archive from "./stdlib.bin";
import build from "./engine-build.json";
import { defineInterpreterRuntime } from "@sandbox-workers/interpreter";
import { createWasmifyEngine } from "@sandbox-workers/interpreter/wasmify";
import { perlRuntime } from "./metadata.js";
import { perlDriver } from "../../../engines/perl/src/engine.mjs";

const engine = createWasmifyEngine(wasm, archive, perlRuntime, build.sha256, {
  driver: perlDriver,
});
const { Worker, Interpreter } = defineInterpreterRuntime(engine);
export { Interpreter };
export default Worker;
