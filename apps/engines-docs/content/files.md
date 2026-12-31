---
title: Environment and files
description: Pass string values to any interpreter and mount read-only or writable files in Python and Perl.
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
import { createSandbox } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

const source = new TextEncoder().encode("def double(n): return n * 2");
using sandbox = await createSandbox(python, {
  mounts: { "/app": { readonly: true, files: { "maths.py": source } } },
  cwd: "/app",
});
const result = await sandbox.evaluate("from maths import double\ndouble(21)");
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 42
```

## Load a Perl file

```js
import { createSandbox } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";

const source = new TextEncoder().encode("sub { 42 }");
using sandbox = await createSandbox(perl, {
  cwd: "/app",
  mounts: { "/app": { readonly: true, files: { "lib/answer.pl": source } } },
});
const result = await sandbox.evaluate('my $answer = do "./lib/answer.pl"; $answer->()');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value); // 42
```

## Save changes between requests

Install `@sandbox-engines/core` alongside the language package. A workspace copies its seed files. The host decides when to save the resulting files, including after an error.

```js
import { createSandbox, createWorkspace } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";

async function increment(files) {
  const app = createWorkspace(files);
  using sandbox = await createSandbox(perl, { cwd: "/app", mounts: { "/app": app } });
  const result = await sandbox.evaluate(`
    open my $in, "<", "data/count" or die $!;
    my $n = <$in> + 1;
    close $in;
    open my $out, ">", "data/count" or die $!;
    print $out $n;
    close $out or die $!;
    $n
  `);
  if (!result.ok) throw new Error(result.error.message);
  return app.files();
}

const saved = await increment({ "data/count": new TextEncoder().encode("40") });
const resumed = await increment(saved);
console.log(new TextDecoder().decode(resumed["data/count"])); // 42
```

Close or flush guest files before reading changes. Each `files()` call copies the current files as relative paths to byte arrays, including binary content. Deleted files disappear. Empty directories and metadata are omitted.

### Per-file limits

Writable files default to 1 MiB each. Set `maxFileBytes` to a positive safe integer to change the limit for one workspace. The same limit applies to initial files and guest writes, including writes after a seek. To allow up to 8 MiB per file, pass the same options when restoring the snapshot.

```js
const options = { maxFileBytes: 8 * 1024 * 1024 };
const app = createWorkspace(files, options);
const restored = createWorkspace(app.files(), options);
```

Snapshots contain only file contents and paths. The host must limit total data separately.

A workspace stays readable after the sandbox closes. Mounting the same workspace object again shares changes. Use a fresh workspace per request for isolation and serialize updates in the host to prevent lost writes. Failed evaluations can leave partial writes.

## Path rules

- Use a single absolute component such as `/app` for each mount. The host reserves `/dev`, `/stdlib`, and `/workspace`.
- File names are relative to the mount. Nested paths such as `lib/answer.pl` work. Empty segments, `.`, `..`, and conflicting file and directory names are invalid.
- Use `readonly: true` for fixed inputs or `createWorkspace()` for writable files. Renames across separate mounts fail.
- Choose an absolute guest directory for `cwd`. JavaScript, Ruby, and PHP reject both filesystem options during creation.

## Legacy Perl CGI scripts

Some counters abort when `flock` or `chmod` returns zero. Both calls report “Function not implemented” by default on read-only and writable mounts. If the host serializes the complete load, evaluate and save cycle and separately controls access to files, it can opt in before compiling the script.

```js
import { exclusiveCgiPrelude } from "@sandbox-engines/perl/legacy-cgi";

const setup = await sandbox.evaluate(exclusiveCgiPrelude);
if (!setup.ok) throw new Error(setup.error.message);
```

The prelude makes unqualified `flock` return 1 for supported requests on open handles and `chmod` return the number of existing paths. It supplies no locking or permission enforcement. It leaves `chown` and `alarm` untouched. An ownership change can report success without changing ownership, and `alarm` returns zero without scheduling a timeout. See the [Perl package documentation](https://github.com/syumai/sandbox-workers/tree/main/packages/engines/perl#legacy-cgi-compatibility) for the supported flags.
