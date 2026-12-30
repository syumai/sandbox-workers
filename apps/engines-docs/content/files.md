---
title: Environment and files
description: Pass string values to any interpreter and mount read-only files in Python and Perl.
---

## Environment variables

Supply a string map as `env` when creating a sandbox. Select the values intended for the guest. Guest code can read and print anything you put there.

| Language | Read the variable named NAME |
| --- | --- |
| JavaScript | `process.env.NAME` |
| Python | `os.environ["NAME"]` after `import os` |
| Perl | `$ENV{NAME}` |
| Ruby | `ENV["NAME"]` |
| PHP | `getenv("NAME")` |

## Import Python from memory

Python and Perl accept `cwd` and `mounts`. The host supplies file contents as byte arrays. The mount path names a directory in the guest. Python adds the requested working directory to its import path.

```js
import { createSandbox } from "@sandbox-engines/python";

const source = new TextEncoder().encode("def double(n): return n * 2");
using python = await createSandbox({
  mounts: { "/app": { readonly: true, files: { "maths.py": source } } },
  cwd: "/app",
});
const result = await python.evaluate("from maths import double\ndouble(21)");
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 42
```

## Load a Perl file

```js
import { createSandbox } from "@sandbox-engines/perl";

const source = new TextEncoder().encode("sub { 42 }");
using perl = await createSandbox({
  cwd: "/app",
  mounts: { "/app": { readonly: true, files: { "lib/answer.pl": source } } },
});
const result = await perl.evaluate('my $answer = do "./lib/answer.pl"; $answer->()');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 42
```

## Path rules

- Use a single absolute component such as `/app` for each mount. The host reserves `/dev`, `/stdlib`, and `/workspace`.
- File names are relative to the mount. Nested paths such as `lib/answer.pl` work. Empty segments, `.`, `..`, and conflicting file and directory names are invalid.
- Set `readonly: true`. The direct API has no writable mounts.
- Choose an absolute guest directory for `cwd`. JavaScript, Ruby, and PHP reject both filesystem options during creation.
