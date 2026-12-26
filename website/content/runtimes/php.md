---
title: PHP
description: Run a PHP script in a fresh, metered WebAssembly instance.
---

The experimental Worker uses [PHP 8.5.14](https://www.php.net/releases/8_5_14.php), compiled from stable source with the [PHP Playground](https://github.com/glassmonkey/php-playground) Web SAPI. It supports [stateless execution](/stateless) and reports `contexts: false`. Every request starts a new instance. The runtime is available from the source tree.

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
