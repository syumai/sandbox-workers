# @sandbox-workers/core

Shared execution protocol, `Workspace` module, and the typed client and
Durable Object for the **Sandbox SDK 1.0**-style API (see
`docs/sandbox-1-0-design.md`). This package contains **no Wasm engine**:
deploy a runtime Worker (`@sandbox-workers/javascript`, `python`, `perl`, or
`ruby`) separately, one per language, and bind it as a Service Binding in
your own Worker.

## Model

Your Worker hosts the `Sandbox` Durable Object (exported from this package)
and calls `getSandbox(env.Sandbox, id)` to get a typed client. A sandbox owns
`/workspace` and a registry of **code contexts**; each context is bound to a
runtime Worker by the **name of a Service Binding** in your own environment
(`createCodeContext({ binding: "PYTHON" })`) — there is no `language` option.
One sandbox can hold contexts of several languages at once, all sharing the
same `/workspace`.

```ts
// cloudflare.config.ts
import { bindings, defineConfig, exports } from "cf/config";

const name = "my-app";
export default defineConfig({
  worker: {
    name,
    entrypoint: "src/index.ts",
    compatibilityDate: "2026-09-04",
    env: {
      Sandbox: bindings.durableObject({ worker: name, exportName: "Sandbox" }),
      PYTHON: bindings.worker({ worker: "sandbox-python" }),
      JAVASCRIPT: bindings.worker({ worker: "sandbox-javascript" }),
      SANDBOX_IDLE_TTL_MS: bindings.text("86400000"),
    },
    exports: {
      Sandbox: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
```

```ts
// your Worker's entry
export { Sandbox } from "@sandbox-workers/core";
```

```ts
import { getSandbox } from "@sandbox-workers/core";

const sandbox = getSandbox(env.Sandbox, "user-42");
const py = await sandbox.interpreter.createCodeContext({ binding: "PYTHON" });
const js = await sandbox.interpreter.createCodeContext({ binding: "JAVASCRIPT" });

await sandbox.interpreter.runCode("open('/workspace/a.txt','w').write('hi')", { context: py });
await sandbox.interpreter.runCode("fs.readFileSync('/workspace/a.txt','utf8')", { context: js });
await sandbox.interpreter.runCode("1 + 1", { binding: "PYTHON" }); // default context for PYTHON

await sandbox.setEnvVars({ TOKEN: "abc", OLD: undefined });
await sandbox.writeFile("/workspace/a.txt", "hi");
await sandbox.getInfo();
await sandbox.destroy();
```

## Scoped cleanup

Use `await using` inside an async function when you want cleanup on return or throw.

```ts
import { createTemporarySandbox, getSandbox } from "@sandbox-workers/core";

async function scratch(env: Env) {
  await using sandbox = createTemporarySandbox<Env>(env.Sandbox);
  await sandbox.writeFile("/workspace/input.txt", "hello");
  return await sandbox.interpreter.runCode("open('/workspace/input.txt').read()", {
    binding: "PYTHON",
  });
}

async function freshContext(env: Env) {
  const sandbox = getSandbox<Env>(env.Sandbox, "user-42");
  await using context = await sandbox.interpreter.createCodeContext({ binding: "PYTHON" });
  return await sandbox.interpreter.runCode("1 + 1", { context });
}
```

`scratch` owns a fresh sandbox with a random ID. Leaving the function destroys its files and contexts. `freshContext` deletes just its new context and keeps the named sandbox and its files. Use `const` for a context you want to keep. Named clients and contexts returned by `listCodeContexts()` have no disposal hook.

## Stateless execution

For a stateless, one-shot alternative with no code context and no files, use
the free `runCode` against a runtime Worker's Service Binding directly:

```ts
import { runCode } from "@sandbox-workers/core";

const result = await runCode(env.PYTHON, "1 + 1", { envVars: { X: "12" } });
```

`runCode(target, code, options?)` requires a Service Binding (`Fetcher`); it
throws synchronously for a Durable Object namespace, since there's no
sandbox id to route through in stateless mode. A runtime Worker deployed
`--stateless` reports `contexts: false`, so
`sandbox.interpreter.createCodeContext({ binding })` fails for it and
`sandbox.interpreter.runCode(code, { binding })` runs through the same
stateless path instead.

`getSandbox(namespace, id, options?)` validates `id` (optionally lowercasing
it first with `{ normalizeId: true }`) against
`/^[A-Za-z0-9._-]{1,63}$/`, rejects a leading/trailing hyphen, and rejects
the reserved names `www`, `api`, `admin`, `root`, `system`, `cloudflare`,
`workers` (case-insensitively) — also exported standalone as
`validateSandboxId(id)`. `namespace` must be a Durable Object namespace bound
to your own `Sandbox` class; it throws synchronously otherwise.

`getSandbox` also takes an optional `Env` type parameter: `getSandbox<Env>(env.Sandbox, id)`
types every `binding` option on `sandbox.interpreter` as `ServiceBindingName<Env>`, the names
of the Service Bindings (values with a `fetch` method) in `Env`, so a misspelled binding name
or the `Sandbox` namespace itself is a compile-time error. This is type-only — the Durable
Object still validates the binding at runtime — and since `Env` can't be inferred from
`namespace` alone, omitting it (`getSandbox(namespace, id)`) keeps `binding` as plain `string`,
exactly as before this type parameter existed.

## API

```ts
const sandbox = getSandbox<Env>(env.Sandbox, "user-42", { normalizeId: true }); // SandboxClient<ServiceBindingName<Env>>

sandbox.id;                                                                // string
sandbox.interpreter;                                                      // CodeInterpreter

await sandbox.interpreter.createCodeContext({ binding, cwd, envVars });    // Promise<CreatedCodeContext>
await sandbox.interpreter.listCodeContexts();                             // Promise<CodeContext[]>
await sandbox.interpreter.deleteCodeContext(ctx.id);                      // Promise<void>
await sandbox.interpreter.runCode(code, {
  context, binding, envVars, timeout, signal,
  onStdout, onStderr, onResult, onError,
});                                                                        // Promise<ExecutionResult>

await sandbox.setEnvVars({ NAME: "value", OLD: undefined });               // Promise<void>; undefined unsets a key

await sandbox.writeFile(path, content, { encoding });                      // Promise<WriteFileResult>; content: string | Uint8Array | ReadableStream<Uint8Array>
await sandbox.readFile(path, { encoding });                                // Promise<ReadFileResult>; { encoding: "none" } -> Promise<ReadFileStreamResult> (content: ReadableStream<Uint8Array>)
await sandbox.mkdir(path, { recursive });                                  // Promise<MkdirResult>
await sandbox.deleteFile(path, { recursive, force });                      // Promise<DeleteFileResult>
await sandbox.renameFile(oldPath, newPath);                                // Promise<RenameFileResult>
await sandbox.moveFile(sourcePath, destinationPath);                       // Promise<MoveFileResult>
await sandbox.listFiles(path, { recursive, includeHidden });               // Promise<ListFilesResult>
await sandbox.exists(path);                                                // Promise<FileExistsResult>

await sandbox.getInfo();                                                   // Promise<SandboxInfo>
await sandbox.destroy();                                                   // Promise<void>; deletes the sandbox

await runCode(env.PYTHON, code, {                                          // stateless; env.PYTHON must be a Service Binding
  envVars, timeout, signal, onStdout, onStderr, onResult, onError,
});                                                                         // Promise<ExecutionResult>
```

`CodeContext` is `{ id, binding, language, cwd, createdAt: Date, lastUsed:
Date }`. `runCode` without `context` requires `binding` and uses (or
creates) the default context for that binding;
`onStdout`/`onStderr`/`onResult`/`onError` fire after the response arrives —
there is no streaming. Files live only under `/workspace`, shared by every
context in the sandbox regardless of language (1 MiB per file, 16 MiB per
workspace, 4096 entries). A sandbox holds at most 8 code contexts across all
bindings; each runtime Worker keeps at most one interpreter instance
resident in memory, restoring others from their snapshot on next use.

## Errors

Every non-200 response is an `ErrorResponse` (`{ code, message, context,
httpStatus, timestamp, operation? }`); the client throws the matching
`SandboxError` subclass:

- `FileNotFoundError`, `FileExistsError`, `FileTooLargeError`,
  `PermissionDeniedError`, `FileSystemError` — file operations
  (`error.context.path`, `.operation`, and, for filesystem failures, the
  Node-style errno in `error.context.errno`)
- `ContextNotFoundError` — `error.context.contextId`
- `ValidationFailedError` — malformed requests, or an unknown/unsupported
  `binding`
- `CodeExecutionError` — the engine failed before producing a result
- `SandboxError` — the base class; also thrown for a non-JSON or malformed
  error body, with `code: "INTERNAL_ERROR"`

```ts
import { FileNotFoundError } from "@sandbox-workers/core";

try {
  await sandbox.readFile("/workspace/missing.txt");
} catch (error) {
  if (error instanceof FileNotFoundError) {
    // error.code === "FILE_NOT_FOUND", error.httpStatus === 404
  }
}
```

See `docs/sandbox-1-0-design.md` for the full model (the sandbox/interpreter
split, the workspace mirror and sync protocol, and the wire contracts on
both sides).

## Building a runtime Worker

This package is the **caller** side only. If you're building the other end
-- a runtime Worker for a language this project doesn't already support --
see [`@sandbox-workers/interpreter`](https://github.com/syumai/sandbox-workers/tree/main/packages/workers/interpreter#readme):
the `Interpreter` Durable Object and Worker entrypoint base classes every
runtime Worker (including this repo's own JavaScript/Python/Perl/Ruby/PHP ones)
is built on.
