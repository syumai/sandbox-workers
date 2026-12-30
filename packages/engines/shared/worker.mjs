import wasm from "./engine.wasm";
import archive from "./stdlib.bin";
import { instantiate, definition } from "./instantiate.js";
async function initialize(options, limits) {
  return instantiate(wasm, archive, options, limits);
}

export default Object.freeze({ ...definition, initialize });
