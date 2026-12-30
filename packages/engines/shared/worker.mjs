import wasm from "./engine.wasm";
import archive from "./stdlib.bin";
import { instantiate } from "./instantiate.js";
export async function createSandbox(options) {
  return instantiate(wasm, archive, options);
}
