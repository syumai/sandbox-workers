# sandbox-engines

[Get started](../../apps/engines-docs/content/get-started.md) · [Languages](../../apps/engines-docs/content/languages.md) · [API](../../apps/engines-docs/content/api.md) · [Limits](../../apps/engines-docs/content/limits.md)

The standalone documentation lives in `apps/engines-docs`. From the repository root, run
`pnpm run engines-docs:dev` to preview it, `pnpm run engines-docs:check` to validate
it, or `pnpm run engines-docs:build` to generate `apps/engines-docs/dist/`.
Run `pnpm run engines-docs:deploy` to validate, build and publish the [Blume site](https://sandbox-engines.syumai.dev/) on Cloudflare Workers. Set `ENGINES_DOCS_SITE_URL` to override the origin used in generated links for a preview build.

Use the shared `createSandbox` function with a named engine from each language package. After building
the monorepo with `pnpm run build:languages` and `pnpm run build:packages`, run
this example from the repository root with Node.js 26.

```js
import { createSandbox } from "@sandbox-engines/core";
import { python } from "@sandbox-engines/python";

using sandbox = await createSandbox(python, { env: { NAME: "Ada" } });
const result = await sandbox.evaluate('import os\nprint(os.environ["NAME"])\n6 * 7');
if (!result.ok) throw new Error(result.error.message);
console.log(result.value, result.stdout); // 42, Ada
```

| Package | sandbox.stateful | cwd and file mounts |
| --- | --- | --- |
| @sandbox-engines/javascript | true | No |
| @sandbox-engines/python | true | Yes |
| @sandbox-engines/perl | true | Yes |
| @sandbox-engines/ruby | true | No |
| @sandbox-engines/php | true | No |

A stateful sandbox preserves guest variables between evaluations. All five engines support repeated
calls to `evaluate` on one handle. Await each evaluation before starting the
next one. Overlapping calls reject. Use separate sandboxes for unrelated users.

Each evaluation returns `stdout`, `stderr`, and either a value or a guest error.
JavaScript console messages are joined with newlines. Scalar conversion and
support for complex values depend on the language. A host failure or trap
can invalidate the sandbox. Check `invalid` before reusing it after rejection.
Both `using` and `await using` release the handle. Explicit `close()` is idempotent.

Unsupported filesystem options throw at creation. Python and Perl accept
read-only mounts and writable in-memory mounts from `createWorkspace()`
in `@sandbox-engines/core`. Call `workspace.files()` to copy the updated files. The internal response size override
is specific to Perl. Guest-side limits may cap results and output even if a
higher host budget is supplied.

Node.js loads local assets. The workerd entry point expects a bundler that
imports Wasm as compiled modules and standard library archives as data. Each
package includes its own engine. No Service Binding or Durable Object is needed.

## Migrating to 0.3

Install `@sandbox-engines/core` alongside the language packages at the same version. Each language exports its named engine. Replace the 0.2 language factory with `createSandbox(engine, options)` from core. Use `SandboxEngine` for an engine selected at runtime. See the [multi-language example](../../apps/engines-docs/content/api.md).

The direct and Cloudflare runtimes share the language drivers and live session implementations. The Workers adapter supplies persistence, RPC envelopes and workspace policy. Direct callers still own their in-memory workspaces.

The optional [Dynamic Workers adapter](../../apps/engines-docs/content/dynamic-workers.md) is available separately as `@sandbox-engines/cloudflare`.

## Release order

Both scopes follow the same tagpr version. Merging a feature PR updates the
release PR. Merging the release PR publishes the tested tarballs from CI via
`.github/workflows/release.yml`. The order is engine core, five language
engines, Cloudflare adapter, Workers core, interpreter, runtime Workers and CLI.

Before the first release, enable [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
for each of the seven packages under `@sandbox-engines`. Use GitHub Actions,
owner `syumai`, repository `sandbox-workers`, workflow `release.yml`, no
environment and permission for `npm publish`. Organization membership alone
does not grant OIDC access. For a new package, bootstrap its npm entry under
the organization before configuring the publisher.

Run `node scripts/pack.mjs` after building and then `pnpm run test:package`.
Preview the release with
`bash scripts/publish-packages.sh "$(node -p 'require("./packages/workers/core/package.json").version')"`.
After a partial failure, dispatch the release workflow with the same tag.
The job skips versions already on npm.
