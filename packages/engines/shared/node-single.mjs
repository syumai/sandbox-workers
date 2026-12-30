import { readFile } from "node:fs/promises";
import { instantiate } from "./instantiate.js";
let module;
export async function createSandbox(options) {
  module ??= readFile(new URL("./engine.wasm", import.meta.url)).then((bytes) =>
    WebAssembly.compile(bytes),
  );
  return instantiate(await module, null, options);
}
