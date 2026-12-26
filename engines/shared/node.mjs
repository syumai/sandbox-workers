import { readFile } from "node:fs/promises";
import { instantiate } from "./instantiate.js";
let assets;
export async function createSandbox(options) {
  assets ??= Promise.all([
    readFile(new URL("./engine.wasm", import.meta.url)).then((bytes) =>
      WebAssembly.compile(bytes),
    ),
    readFile(new URL("./stdlib.bin", import.meta.url)),
  ]);
  const [module, archive] = await assets;
  return instantiate(module, archive, options);
}
