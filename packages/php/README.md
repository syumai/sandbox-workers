# sandbox-workers for PHP

Experimental stateless runtime compiled from the official PHP 8.5.14 release with PHP Playground’s Web SAPI. Every call starts a new interpreter with 64 MiB linear memory and 10 million fuel ticks. Public network access, host files, process creation, Composer installs and persistent code contexts are unavailable.

Bind the private Worker as PHP and call it from a Worker with the shared client.

```ts
import { runCode } from "@sandbox-workers/core";

const output = await runCode(env.PHP, '$x = (int) getenv("X"); $x ** 2;', {
  envVars: { X: "12" },
});
```

Use a single script with optional PHP opening and closing tags. Echo writes logs. The last top-level expression supplies the result. Scalars become text, arrays and objects become JSON, and null yields no result. Use getenv or $_ENV for request variables. Mixed HTML templates are unsupported.

See THIRD_PARTY_NOTICES.md and licenses/ before redistribution. The Zend Engine is freely available at http://www.zend.com
