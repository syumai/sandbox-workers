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

Install `@sandbox-engines/javascript` in a Worker project. Use this module as its entry point. A request to `/?n=7` should return `{"square":49}`.

```js
import { createSandbox } from "@sandbox-engines/javascript";

export default {
  async fetch(request) {
    const n = new URL(request.url).searchParams.get("n");
    if (!n || !/^[0-9]{1,6}$/.test(n)) {
      return new Response("Supply up to six digits in n", { status: 400 });
    }
    const sandbox = await createSandbox({ env: { N: n } });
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
