import { readFile } from "node:fs/promises";
import { instantiate, definition } from "./instantiate.js";
let assets;
async function initialize(options, limits) {
  assets ??= Promise.all([
    readFile(new URL("./engine.wasm", import.meta.url)).then((bytes) =>
      WebAssembly.compile(bytes),
    ),
    readFile(new URL("./stdlib.bin", import.meta.url)),
  ]);
  const [module, archive] = await assets;
  return instantiate(module, archive, options, limits);
}

export default Object.freeze({ ...definition, initialize });
