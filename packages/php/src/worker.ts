import wasm from "./engine.wasm";
import build from "./engine-build.json";
import {
  defineInterpreterRuntime,
  type Engine,
} from "@sandbox-workers/interpreter";
import { phpRuntime } from "./metadata.js";
import { runPHP } from "./engine.mjs";

const engine: Engine = {
  language: phpRuntime.id,
  engineName: phpRuntime.engine,
  build: build.sha256,
  limits: phpRuntime.limits,
  run: (payload) => runPHP(wasm, payload, phpRuntime.limits),
};

export default defineInterpreterRuntime(engine).Worker;
