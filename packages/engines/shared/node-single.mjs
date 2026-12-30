import { readFile } from "node:fs/promises";
import { instantiate, definition } from "./instantiate.js";
let module;
async function initialize(options, limits) {
  module ??= readFile(new URL("./engine.wasm", import.meta.url)).then((bytes) =>
    WebAssembly.compile(bytes),
  );
  return instantiate(await module, null, options, limits);
}

export default Object.freeze({ ...definition, initialize });
