// Adapt only the SHA-256-pinned Emscripten loader. Keep this generated code
// outside src so that builds verify both halves of the ABI before bundling.
export function phpLoader(source) {
  function replace(pattern, replacement) {
    const next = source.replace(pattern, replacement);
    if (next === source) throw new Error("Unexpected PHP loader: " + pattern);
    source = next;
  }
  replace(
    /var ENVIRONMENT_IS_WEB[\s\S]*?var thisProgram/,
    "var ENVIRONMENT_IS_WEB=false, ENVIRONMENT_IS_WORKER=false, ENVIRONMENT_IS_NODE=false; var thisProgram",
  );
  replace(
    /var lang =[\s\S]*?var env = \{[\s\S]*?\};\s*for \(var x in ENV\)/,
    "var env = Object.create(null); for (var x in ENV)",
  );
  replace(
    "createSocket(family, type, protocol) {",
    "createSocket(family, type, protocol) { throw new FS.ErrnoError(138);",
  );
  replace("WebSocketConstructor = WebSocket;", "throw new FS.ErrnoError(138);");
  // Bound JS-backed MEMFS separately from the Wasm linear-memory ceiling.
  for (const [signature, hook] of [
    ["createNode(parent, name, mode, dev) {", "Module.allocateNode();"],
    ["resizeFileStorage(node, newSize) {", "Module.allocate(newSize);"],
    [
      "write(stream, buffer, offset, length, position, canOwn) {",
      "Module.writeFile(stream.node, position, length);",
    ],
  ])
    replace(signature, signature + hook);
  // The runtime is statically imported. Synchronous startup also keeps aborts
  // and fuel exhaustion during constructors inside the caller's error path.
  replace(
    /async function run\(\) \{[\s\S]*?return PHPLoader;/,
    `
    var wasmExports = Module.instantiate(getWasmImports());
    assignWasmExports(wasmExports);
    updateMemoryViews();
    preRun();
    if (runDependencies) throw new Error("Async PHP dependencies unsupported");
    initRuntime();
    postRun();
    return PHPLoader;`,
  );
  return source;
}
