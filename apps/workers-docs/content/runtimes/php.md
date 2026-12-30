---
title: PHP
description: Run PHP scripts and persistent code contexts in WebAssembly.
---

The `@sandbox-workers/php` Worker uses [PHP 8.6.1](https://www.php.net/releases/8_6_1.php), compiled from stable source with [syumai/php-wasm](https://github.com/syumai/php-wasm) for WASI. It supports [stateless execution](/stateless) and [code contexts](/stateful/code-contexts).

## Deploy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fphp)

Or, with the CLI:

```sh
pnpm dlx @sandbox-workers/cli init php my-sandbox
```

See [deployment setup](/deploy) and [Service Bindings](/configuration/cloudflare). The template requires a Paid plan and creates no public URL.

## Example

Set the environment variable `NAME` to `world`. Run this script in the Playground.

```php
$name = getenv('NAME');
echo "Hello, $name!\n";
['name' => $name, 'answer' => 6 * 7];
```

The greeting appears in stdout. The last expression returns a JSON object. Scalars produce text and null produces no result. Opening and closing PHP tags are optional for a single script.

## HTML templates

Choose **HTML template** in the Playground, or try this example.

```php
<ul>
<?php foreach (['Tea & coffee', 'Water'] as $item): ?>
  <li><?= htmlspecialchars($item) ?></li>
<?php endforeach; ?>
</ul>
```

PHP runs the entire template in one evaluation. Rendered HTML goes to `logs.stdout`. The Playground displays it as text. Use an explicit `return` inside a PHP block to provide a separate result. Templates share variables with other cells in the same code context.

## Stateful execution

Select PHP and REPL in the Playground. Enter these lines one at a time in the same context.

```php
$x = 41;
function inc($n) { return $n + 1; }
inc($x)
```

The last line returns `42`. Variables, functions, classes and object mutations persist in the context. When the File API is enabled, use `/workspace` for files shared across contexts. Close open files before the end of an evaluation to allow a snapshot. A fatal error or `exit` ends the current instance. The next call can resume from the last saved snapshot.

## Limits

The Worker uses up to 64 MiB of linear memory and 10 million fuel ticks. It supports request-local environment values via `getenv()` and `$_ENV` and, for stateless execution, a private `/tmp` that disappears after each call. Network access, subprocesses, Composer installs and external extensions are unavailable.

The prebuilt module exposes functions such as `exec()` and `fsockopen()`. The WASI host provides no subprocess or network access, so these calls fail even when `function_exists()` returns true.

The WASI build includes Core, date, pcre, ctype, hash, json, lexbor, random, Reflection, uri, SPL, tokenizer and standard. Scripts that rely on other extensions such as mbstring, SQLite, OpenSSL or zip need changes. Fibers are unsupported.
