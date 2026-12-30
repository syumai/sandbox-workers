import wasm from "./engine.wasm";
import { instantiate, definition } from "./instantiate.js";
async function initialize(options, limits) {
  return instantiate(wasm, null, options, limits);
}

export default Object.freeze({ ...definition, initialize });
