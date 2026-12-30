---
title: Embed in workerd
description: Bundle an interpreter with a Worker and evaluate code inside the request handler.
---

The same package import works in Node.js and workerd. In Node.js the loader reads assets from the package directory. In workerd the bundler resolves the `workerd` export and supplies the assets as module imports.

## Bundle the assets

- Load `engine.wasm` as a compiled `WebAssembly.Module`.
- For Python, Perl, and Ruby (0.2.3 or later), load `stdlib.bin` as binary data. A URL string cannot supply the archive.
- Perl also requires WebAssembly memory64 support.

Check your deployment size against the host's limits after bundling. Import just the language you need.

## Return a computed result

Install `@sandbox-engines/core` and `@sandbox-engines/javascript` in a Worker project. Use this module as its entry point. A request to `/?n=7` should return `{"square":49}`.

```js
import { createSandbox } from "@sandbox-engines/core";
import { javascript } from "@sandbox-engines/javascript";

export default {
  async fetch(request) {
    const n = new URL(request.url).searchParams.get("n");
    if (!n || !/^[0-9]{1,6}$/.test(n)) {
      return new Response("Supply up to six digits in n", { status: 400 });
    }
    const sandbox = await createSandbox(javascript, { env: { N: n } });
    try {
      const result = await sandbox.evaluate("Number(process.env.N) ** 2");
      if (!result.ok) return new Response("Evaluation failed", { status: 500 });
      return Response.json({ square: result.value });
    } finally {
      sandbox.close();
    }
  },
};
```

The handler passes input through the environment and evaluates a fixed program. Each request owns its handle. Keeping a mutable sandbox at module scope can mix state between visitors or cause overlapping calls. Use a separate persistence layer when state must outlive a request.

## Standard library lifetime

Python, Perl and Ruby decode their packaged standard library once per archive object in each isolate. The first sandbox pays the decompression cost. Later sandboxes reuse the decoded entries. Each gets a fresh directory tree, file descriptors, offsets and private bytes for files it accesses. Application mounts and interpreter memory stay separate.

The decoded bytes consume memory while the archive is reachable. For example, the Perl archive retains about 33 MiB of decoded file data in a local workerd measurement. Include this cost when choosing which engines to load together. When calling `createWasi` directly, reuse the same immutable archive object and supply a new object when its content changes.

To load engines in a child Worker, see [Cloudflare Dynamic Workers](/dynamic-workers).
