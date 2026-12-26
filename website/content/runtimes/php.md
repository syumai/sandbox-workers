---
title: PHP
description: Run a PHP script in a fresh, metered WebAssembly instance.
---

The experimental PHP runtime uses [PHP Playground](https://php-play.dev/)'s PHP 8.5.13-dev build. It supports [stateless execution](/stateless) and reports `contexts: false`. Every request starts a new instance. The runtime is available from the source tree.

## Example

Set the environment variable `NAME` to `world`. Run this script in the Playground.

```php
$name = getenv('NAME');
echo "Hello, $name!\n";
['name' => $name, 'answer' => 6 * 7];
```

The greeting appears in stdout. The last expression returns a JSON object. Scalars produce text and null produces no result. Opening and closing PHP tags are optional for a single script. Mixed HTML templates are unsupported.

## Limits

The Worker uses 64 MiB of linear memory and 10 million fuel ticks. It supports request-local environment values via `getenv()` and `$_ENV` and temporary files under `/tmp`. Files disappear after execution. Network access, subprocesses, Composer installs and external extensions are unavailable.

The Zend Engine is freely available at http://www.zend.com
