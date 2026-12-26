# sandbox-workers for PHP

Experimental stateless runtime compiled from the official PHP 8.5.14 release with [syumai/php-wasm](https://github.com/syumai/php-wasm) for WASI. Every call starts a new interpreter with up to 64 MiB of linear memory and 10 million fuel ticks. Public network access, host files, process creation, Composer installs and persistent code contexts are unavailable.

Bind the private Worker as PHP and call it from a Worker with the shared client.

```ts
import { runCode } from "@sandbox-workers/core";

const output = await runCode(env.PHP, '$x = (int) getenv("X"); $x ** 2;', {
  envVars: { X: "12" },
});
```

Use a single script with optional PHP opening and closing tags. Echo writes logs. The last top-level expression supplies the result. Scalars become text, arrays and objects become JSON, and null yields no result. Use getenv or $_ENV for request variables. Mixed HTML templates are unsupported.

The WASI build includes Core, date, pcre, ctype, hash, json, lexbor, random, Reflection, uri, SPL, tokenizer and standard. Scripts that rely on other extensions such as mbstring, SQLite, OpenSSL or zip need changes. Fibers are unsupported.

See THIRD_PARTY_NOTICES.md and licenses/ before redistribution. The Zend Engine is freely available at http://www.zend.com
