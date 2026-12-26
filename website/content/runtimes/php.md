---
title: PHP
description: Run a PHP script in a fresh, metered WebAssembly instance.
---

The experimental Worker uses [PHP 8.6.1](https://www.php.net/releases/8_6_1.php), compiled from stable source with [syumai/php-wasm](https://github.com/syumai/php-wasm) for WASI. It supports [stateless execution](/stateless) and reports `contexts: false`. Every request starts a new instance. The runtime is available from the source tree.

## Example

Set the environment variable `NAME` to `world`. Run this script in the Playground.

```php
$name = getenv('NAME');
echo "Hello, $name!\n";
['name' => $name, 'answer' => 6 * 7];
```

The greeting appears in stdout. The last expression returns a JSON object. Scalars produce text and null produces no result. Opening and closing PHP tags are optional for a single script. Mixed HTML templates are unsupported.

## Limits

The Worker uses up to 64 MiB of linear memory and 10 million fuel ticks. It supports request-local environment values via `getenv()` and `$_ENV` and temporary files under `/tmp`. Files disappear after execution. Network access, subprocesses, Composer installs and external extensions are unavailable.

The prebuilt module exposes functions such as `exec()` and `fsockopen()`. The WASI host provides no subprocess or network access, so these calls fail even when `function_exists()` returns true.

The WASI build includes Core, date, pcre, ctype, hash, json, lexbor, random, Reflection, uri, SPL, tokenizer and standard. Scripts that rely on other extensions such as mbstring, SQLite, OpenSSL or zip need changes. Fibers are unsupported.
