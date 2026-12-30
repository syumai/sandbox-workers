# sandbox-workers for PHP

PHP runtime using the prebuilt PHP 8.6.1 WASI module from [syumai/php-wasm](https://github.com/syumai/php-wasm). Each interpreter has up to 64 MiB of linear memory and 10 million fuel ticks. Public network access, host files, process creation, and Composer installs are unavailable.

Bind the private Worker as PHP and call it from a Worker with the shared client.

```ts
import { runCode } from "@sandbox-workers/core";

const output = await runCode(env.PHP, '$x = (int) getenv("X"); $x ** 2;', {
  envVars: { X: "12" },
});
```

For stateful execution, deploy with the Interpreter binding and use a code context on the caller's Sandbox Durable Object. Top-level variables, functions and classes survive between calls to the same context. The shared workspace is available under `/workspace` when the File API is enabled. Plain `runCode` calls stay isolated.

PHP opening and closing tags are optional for a single script. Echo writes logs. The last top-level expression supplies the result. Scalars become text, arrays and objects become JSON, and null yields no result. Use getenv or $_ENV for request variables. Mixed HTML templates such as `<p><?= 6 * 7 ?></p>` write rendered text to `logs.stdout`. Use an explicit `return` in a template to supply a separate result.

The prebuilt module exposes functions such as `exec()` and `fsockopen()`. The WASI host provides no subprocess or network access, so these calls fail even when `function_exists()` returns true.

The WASI build includes Core, date, pcre, ctype, hash, json, lexbor, random, Reflection, uri, SPL, tokenizer and standard. Scripts that rely on other extensions such as mbstring, SQLite, OpenSSL or zip need changes. Fibers are unsupported.

See THIRD_PARTY_NOTICES.md and licenses/ before redistribution.
