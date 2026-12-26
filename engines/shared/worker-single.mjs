import wasm from "./engine.wasm";
import { instantiate } from "./instantiate.js";
export async function createSandbox(options) {
  return instantiate(wasm, null, options);
}
