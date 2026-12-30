# sandbox-workers

Self-hosted code sandboxes on Cloudflare Workers for JavaScript, Python, Perl, Ruby, and PHP. Each language runs as a Wasm runtime Worker in your own account, called through Service Bindings. This repository's website is the **sandbox-workers Playground**, a demo that uses the same runtime packages you deploy.

To run interpreters directly in Node.js or workerd, see the [sandbox-engines documentation](https://sandbox-engines.syumai.dev/). Build the standalone site with `pnpm run engines-docs:build` or preview it with `pnpm run engines-docs:dev`.

## Repository layout

| Directory | Contents |
| --- | --- |
| [`packages/workers/`](packages/workers/) | Published `@sandbox-workers/*` packages, including the client, interpreter, CLI and language Workers |
| [`packages/engines/`](packages/engines/) | Published `@sandbox-engines/*` packages for running Wasm directly in Node.js or workerd |
| [`apps/playground/`](apps/playground/) | Browser UI, examples and Cloudflare deployments for the gateway and five runtime Workers |
| [`apps/workers-docs/`](apps/workers-docs/) | sandbox-workers documentation served alongside the Playground |
| [`apps/engines-docs/`](apps/engines-docs/) | Standalone sandbox-engines documentation |
| [`docs/`](docs/) | Architecture, design decisions and runtime notes |
| [`templates/`](templates/) | Deployable Cloudflare projects pinned to a release |
| [`scripts/`](scripts/) | Build, packaging, template generation and release tools |
| [`tests/`](tests/) | Unit, integration, type and package tests with Worker fixtures |

JavaScript, Python, Perl, Ruby, and PHP each run in a separate Worker. See [language runtimes](docs/languages.md) for compatibility limits and the PHP runtime.

## Engines

- [goccy/spidermonkey-wasm](https://github.com/goccy/spidermonkey-wasm) v0.3.0 — SpiderMonkey 162
- [goccy/python-wasm](https://github.com/goccy/python-wasm) v0.3.0 — CPython 3.14.6
- [goccy/perl-wasm](https://github.com/goccy/perl-wasm) v0.3.2 — Perl 5.44.0
- [PHP 8.6.1](https://www.php.net/releases/8_6_1.php) compiled with [syumai/php-wasm](https://github.com/syumai/php-wasm) for WASI
- [syumai/ruby-wasm](https://github.com/syumai/ruby-wasm) — CRuby 4.1.0

The build verifies pinned interpreters, adds fuel metering and memory caps with Binaryen, and wraps each engine in a Worker.

## Deploy to Cloudflare

Each button creates one private runtime Worker. Add its deployed name as a Service Binding in your caller afterward. These source templates build from source and do not depend on the npm packages.

| Runtime    | Deploy                                                                                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JavaScript | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fjavascript) |
| Python     | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fpython)     |
| Perl       | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fperl)       |
| Ruby       | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fruby)       |
| PHP        | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsyumai%2Fsandbox-workers%2Ftree%2Fmain%2Ftemplates%2Fphp)        |

The source repository and template directories must be public and available on `main` before others can use these buttons. The templates require a Workers Paid plan. Read each runtime's `LICENSE` and `THIRD_PARTY_NOTICES.md` before use or redistribution.

Documentation is built with **Blume** and served at `/docs/` alongside the Playground. Run `pnpm docs:dev` for docs-only development, `pnpm build:docs` to build, and `pnpm docs:check` to validate links. Source pages live in `apps/workers-docs/content/`.

## Deploy a runtime

These commands use the published npm packages. For local tarballs, see the packaging section below.

```sh
pnpm dlx @sandbox-workers/cli init javascript,python my-sandbox
cd my-sandbox
pnpm install
pnpm run dry-run
pnpm run deploy
```

The generated Worker entrypoint is one line:

```js
export { default, Interpreter } from "@sandbox-workers/javascript";
```

Packages include **prebuilt Wasm**, so consumers do not need Binaryen or a C++ compiler. The default Worker name is `sandbox-javascript`; choose a unique name in your account before deploying. Public and preview URLs are disabled.

Add a Service Binding to your application's `cloudflare.config.ts`:

```ts
// Import { bindings } from "cf/config" and add to worker.env in cloudflare.config.ts
JAVASCRIPT: bindings.worker({ worker: "sandbox-javascript" }),
```

Install `@sandbox-workers/core` in the calling application:

```ts
import { runCode } from "@sandbox-workers/core";

export default {
  async fetch(request, env) {
    const output = await runCode(
      env.JAVASCRIPT,
      "console.log(process.env.X);\nawait Promise.resolve(Number(process.env.X) ** 2);",
      { envVars: { X: "12" } },
    );
    return Response.json(output);
  },
};
```

A Service Binding targets a **Worker deployed in your account**. Deploy the runtime before the calling application. `runCode` sends code only to that binding, never to the public Playground; it requires a Service Binding specifically (a `Sandbox` Durable Object namespace throws synchronously — see below). The core package is optional if you call `binding.fetch()` directly.

### Python, Perl, Ruby, and PHP

For a single runtime, replace `javascript,python` in the installation command with `python`, `perl`, `ruby`, or `php`. The client takes only the binding, the code, and options, for example `runCode(env.PYTHON, code)`; the runtime is whichever Worker that binding targets. Each initializer generates the required configuration, and the Vite plugin packages the Python, Perl and Ruby standard libraries as Data modules.

#### Try PHP locally

Build from source with `pnpm run build` and start the local Playground with `pnpm run dev:cf`. Try `POST /execute/php` with `{"code":"(int) getenv(\"X\") ** 2;", "envVars":{"X":"12"}}`. See [sandbox-workers for PHP](packages/workers/php/README.md) for script semantics. Select PHP and REPL to reuse variables and functions across calls.

### Sandboxes and code contexts

`runCode` above is stateless: every call boots a fresh Wasm instance, with no persistence between calls. For a durable, stateful alternative, **your own Worker** — not the runtime Worker — hosts a `Sandbox` Durable Object (from `@sandbox-workers/core`) with a shared `/workspace` and one or more **code contexts**, each bound to a runtime Worker by the **name of a Service Binding** — there is no `language` option. Top-level variables persist across calls in the same context, surviving Durable Object eviction, hibernation, and redeploys via a memory snapshot taken after each execution. Code contexts are supported for JavaScript, Python, Perl, Ruby, and PHP. A runtime Worker generated with `--stateless` reports `contexts: false`.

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
      JAVASCRIPT: bindings.worker({ worker: "sandbox-javascript" }),
    },
    exports: {
      Sandbox: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
```

```ts
import { getSandbox } from "@sandbox-workers/core";

export { Sandbox } from "@sandbox-workers/core";

const sandbox = getSandbox(env.Sandbox, "user-42");
const ctx = await sandbox.interpreter.createCodeContext({ binding: "JAVASCRIPT", cwd: "/workspace" });
await sandbox.interpreter.runCode("counter = 1", { context: ctx });
await sandbox.interpreter.runCode("counter += 1; counter", { context: ctx }); // 2
await sandbox.writeFile("/workspace/notes.txt", "hi");
await sandbox.readFile("/workspace/notes.txt");
```

For scoped cleanup, use `await using ctx = await sandbox.interpreter.createCodeContext(...)` to delete only the new context. Use `await using sandbox = createTemporarySandbox(env.Sandbox)` for a fresh workspace that is destroyed on exit. See [scoped cleanup](packages/workers/core/README.md#scoped-cleanup).

One sandbox can hold contexts of several languages at once, all sharing the same `/workspace`. See the [sandboxes and code contexts guide](apps/workers-docs/content/stateful/code-contexts.md) and [language runtimes](docs/languages.md) for the client API, the files API, per-language REPL semantics, and the snapshot mechanism.

## Develop the Playground

Use Node.js 26.15.1 (pinned in `.node-version`) and pnpm 12.31.0. CI also tests on Node.js 24 (24.11+). The Perl engine uses WebAssembly memory64.

The workspace uses [Vite+](https://viteplus.dev/) for task orchestration, UI builds, runtime bundling, tests, formatting, and linting. With a global `vp`, use `vp install --frozen-lockfile` and `vp run dev`. The pnpm scripts below use the workspace version of Vite+.

```sh
pnpm install --frozen-lockfile
pnpm run dev
# http://localhost:8787
```

`pnpm run build` creates the engine snapshots and fuel instrumentation, builds package JavaScript and types, then builds the UI. The first build requires network access and can take several minutes. Runtime Workers import the packages' public entrypoints; the gateway imports only their lightweight `/metadata` exports.

```sh
pnpm run build:ui        # UI changes
pnpm run build:packages  # Host/core changes; no Wasm rebuild
pnpm run build:languages # Download, verify, and instrument all five engines
pnpm run check          # Vite+ formatting, linting and TypeScript checks
pnpm test               # Vitest via Vite+
pnpm run fmt            # Format project code with Oxfmt
pnpm run test:http      # HTTP checks for all five languages; requires a running Playground
pnpm run dry-run        # Rebuild and inspect all five Workers without deploying
```

Use `vp run build` for the complete build, including Wasm and docs. `vp build` builds just the UI. Use `vp run test` to compile the shared packages before running Vitest. After building, use `vp test` for watch mode.

The Playground uses [Cloudflare Vite plugin v2](https://developers.cloudflare.com/workers/vite-plugin/) and the [Cloudflare CLI](https://developers.cloudflare.com/cf/). Each Worker under `apps/playground/workers/` has its own `cloudflare.config.ts` and `vite.config.ts`. The gateway loads the five engines as auxiliary Workers during development. Production builds keep them separate. The Worker projects install the Vite executable directly for cf, while Vite+ runs workspace tasks.

After building, run `pnpm run dev:cf` on port 8787 or `pnpm run dev:workspace` to enable the local File API. The default configuration disables the File API. Local state lives under `apps/playground/workers/gateway/.cloudflare/`.

Upstream Wasm and standard library downloads are cached in `.cache/languages/`. Each `apps/playground/workers/<name>/worker.ts` is the entrypoint for the Cloudflare project in the same directory. Shared Wasm and binary asset declarations live in `packages/types/`.

The PHP, Python and Perl downloads are verified against pinned SHA-256 digests. Ruby uses a pre-metered Worker binary and library archive with pinned SHA-256 digests. Consumers of published packages do not run these build steps.

Code is a **script**: the value of the last top-level expression is the result; a top-level `return` is not part of the supported contract. Data is passed with `envVars` (string values only) and read as `process.env.NAME` (JavaScript), `os.environ["NAME"]` (Python), `$ENV{NAME}` (Perl), `ENV["NAME"]` (Ruby), or `getenv("NAME")` (PHP). No context persists between calls — every call boots a fresh Wasm instance. ES module imports, Node/npm resolution, and external networking are unsupported. The editor includes language-specific examples, syntax highlighting, output tabs, local draft storage, and Cmd/Ctrl+Enter execution.

The editor toolbar has a **Script**/**REPL** mode toggle. Script is the stateless behavior above. REPL turns the editor into a real, line-at-a-time REPL: a fixed-height, one-line prompt (pre-filled with a declaration template, and per-language SNIPPETS to insert without evaluating) submits each line against the default code context of a durable, per-browser Playground sandbox (see [Sandboxes and code contexts](#sandboxes-and-code-contexts)), appending its result to a scrolling log above the prompt — both keep a constant height as the log or a multi-line entry grows, scrolling internally instead — so top-level state and a `/workspace` directory persist between lines; the result pane then also shows sandbox status (executions, cwd, snapshot size, time until idle expiry) and a Workspace tab for browsing/editing/deleting files. The public Playground deploys with `SANDBOX_FILE_API=disabled` (see `apps/playground/workers/gateway/cloudflare.config.ts`), so on it the Workspace tab is hidden and guest code cannot read or write `/workspace`; run `pnpm run dev:workspace` to try the file features locally.

The JavaScript runtime also accepts TypeScript automatically: no `language` option, no separate mode — code is parsed as JavaScript first, and only code that fails to parse falls back to stripping TypeScript-only syntax (types, `interface`, generics, `as`/`satisfies`, `enum`) before running. Types are stripped, not checked, so a type error still runs like any other JavaScript mistake. `import`/`export` remain unsupported.

Use a Paid plan for runtime performance evaluation. The 64 MiB upload limit is separate from CPU and runtime memory limits. Validation so far covers local workerd and dry-run builds; production CPU time and concurrent workloads have not been measured.

## Package and validate

```sh
pnpm run pack
# dist/sandbox-workers-cli-<version>.tgz
# dist/sandbox-workers-core-<version>.tgz
# dist/sandbox-workers-interpreter-<version>.tgz
# dist/sandbox-workers-javascript-<version>.tgz
# dist/sandbox-workers-python-<version>.tgz
# dist/sandbox-workers-perl-<version>.tgz
# dist/sandbox-workers-php-<version>.tgz
# dist/sandbox-workers-ruby-<version>.tgz
pnpm run test:package
```

Package tests install tarballs outside the workspace and verify the initializer, overwrite protection, private Worker configuration, typed client, and cf dry-run builds. Runtime packages include executable JavaScript, types, Wasm, documentation, and licenses. They do not require the Playground or its build dependencies.

To try a local tarball manually:

```sh
node packages/workers/cli/bin/cli.mjs init javascript,python /tmp/my-sandbox
cd /tmp/my-sandbox
pnpm add /absolute/path/to/dist/sandbox-workers-javascript-<version>.tgz /absolute/path/to/dist/sandbox-workers-python-<version>.tgz
pnpm run dry-run
```

## Release

The [standalone engines](packages/engines/README.md#release-order) share the Workers release version. Configure npm Trusted Publishing for both scopes before merging a release PR.

Worker releases are automated with [tagpr](https://github.com/Songmu/tagpr), configured in `.tagpr`. Every pull request merged to `main` may carry a `minor` or `major` label; a PR with neither label produces a patch release.

1. Merge pull requests as usual, adding a `minor` or `major` label when a change should bump beyond a patch. tagpr keeps a "Release vX.Y.Z" pull request open and up to date, bumping the version across the manifests under `packages/engines/*` and `packages/workers/*` and each runtime's `src/metadata.ts`, and updating `CHANGELOG.md`.
2. Review the open release pull request: check `CHANGELOG.md`, the bumped version files, and — for any runtime whose engine changed — that runtime's `THIRD_PARTY_NOTICES.md`.
3. Merge the release pull request. `.github/workflows/release.yml` rebuilds and validates the merge commit (`build:languages`, `build:packages`, `check`, `test`, `scripts/pack.mjs`, `test:package`), tags `vX.Y.Z`, creates a GitHub Release with the tested tarballs attached, publishes `@sandbox-engines/{core,javascript,python,perl,ruby,php}` followed by `@sandbox-workers/{core,interpreter,javascript,python,perl,ruby,php,cli}` to npm using npm trusted publishing (OIDC; no long-lived npm token is stored), and re-pins `templates/*` (the "Deploy to Cloudflare" buttons) to the new tag, pushing that as a follow-up commit to `main`.

To re-pin the templates by hand, run `pnpm templates:pin <ref>` (e.g. a tag) and commit the result. `pnpm test:templates` verifies a pin end to end by building and dry-running each template in isolation (one full engine build per language, several minutes).

Deploy the Playground separately with `pnpm run deploy:engines`, followed by `pnpm run deploy:gateway`. Updating an npm dependency does not update a running Worker until the consumer redeploys it.

## Continuous integration

`.github/workflows/ci.yml` runs the full build, tests, packaging, and package tests on every pull request, caching the downloaded and instrumented engines so runs stay fast.

## Add another runtime

Create `packages/workers/<language>` with an independent Worker, Wasm engine, and metadata export, published as `@sandbox-workers/<language>`. Keep the shared JSON contract in core and language-specific engines, dependencies, and limits in their runtime packages. Register it in the shared CLI, then add a Service Binding, registry entry, editor extension, and examples to the Playground.

A runtime Worker's own Durable Object/Worker-entrypoint plumbing doesn't need reimplementing: `@sandbox-workers/interpreter` is the published package all five of this repo's runtime Workers are built on (`defineInterpreterRuntime(engine)`), and it's what a **third party** builds a sandbox-workers-compatible runtime for another language on too, without depending on this repository at all — see [Build your own runtime](https://github.com/syumai/sandbox-workers/tree/main/packages/workers/interpreter#readme) and `tests/fixtures/custom-runtime/` for a worked example.

[JavaScript architecture](docs/runtime.md) · [Language runtimes](docs/languages.md) · [JavaScript package](packages/workers/javascript/README.md) · [Shared client](packages/workers/core/README.md)

## License

Original sandbox-workers code is licensed under the [MIT License](LICENSE), copyright (c) 2026 syumai. Bundled interpreters and third-party components retain their upstream licenses; see each runtime package's `THIRD_PARTY_NOTICES.md` and `licenses/` directory.
