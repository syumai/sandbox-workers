# Changelog

## [v0.3.2](https://github.com/syumai/sandbox-workers/compare/v0.3.1...v0.3.2) - 2026-12-31

### Other changes
- Remove obsolete sandbox-engines v0.2 guidance by @syumai in https://github.com/syumai/sandbox-workers/pull/49

## [v0.3.1](https://github.com/syumai/sandbox-workers/compare/v0.3.0...v0.3.1) - 2026-12-31

### Other changes
- Make the Playground REPL work like a terminal by @syumai in https://github.com/syumai/sandbox-workers/pull/45
- Allow writable workspaces to configure the per-file size limit by @syumai in https://github.com/syumai/sandbox-workers/pull/48

## [v0.3.0](https://github.com/syumai/sandbox-workers/compare/v0.2.3...v0.3.0) - 2026-12-30

### Features
- Unify named sandbox engines and Worker session execution by @syumai in https://github.com/syumai/sandbox-workers/pull/38
### Other changes
- Organize packages and apps, publish sandbox-engines docs, and use cf dev for Worker fixtures by @syumai in https://github.com/syumai/sandbox-workers/pull/29
- Complete PHP deployment docs and verify all Cloudflare buttons by @syumai in https://github.com/syumai/sandbox-workers/pull/34
- Add writable engine workspaces, cache stdlibs and support legacy Perl CGI by @syumai in https://github.com/syumai/sandbox-workers/pull/35
- Migrate all five language engine adapters to TypeScript by @syumai in https://github.com/syumai/sandbox-workers/pull/39
- Ship portable engine bundles and a standalone Cloudflare Dynamic Workers adapter by @syumai in https://github.com/syumai/sandbox-workers/pull/41
- Update the affected workerd build for RPC argument lifetime handling by @syumai in https://github.com/syumai/sandbox-workers/pull/44

## [v0.2.3](https://github.com/syumai/sandbox-workers/compare/v0.2.2...v0.2.3) - 2026-12-30

### Other changes
- Support stateful PHP sandboxes and durable code contexts by @syumai in https://github.com/syumai/sandbox-workers/pull/21
- Add a standalone documentation site for sandbox-engines by @syumai in https://github.com/syumai/sandbox-workers/pull/24
- Keep the mobile Playground editor, output and Run button in one viewport by @syumai in https://github.com/syumai/sandbox-workers/pull/23
- Clean up temporary directories after CLI, package and template tests by @syumai in https://github.com/syumai/sandbox-workers/pull/25
- Enable stateful Ruby contexts with CRuby 4.1 and syumai/ruby-wasm by @syumai in https://github.com/syumai/sandbox-workers/pull/26
- Support mixed HTML and PHP templates in scripts and persistent contexts by @syumai in https://github.com/syumai/sandbox-workers/pull/27

## [v0.2.2](https://github.com/syumai/sandbox-workers/compare/v0.2.1...v0.2.2) - 2026-12-26

### Other changes
- Pin the deploy templates to v0.2.1 by @syumai in https://github.com/syumai/sandbox-workers/pull/16
- Add a stateless PHP 8.5.14 runtime to sandbox-workers by @syumai in https://github.com/syumai/sandbox-workers/pull/18
- Use the prebuilt PHP 8.6.1 WASI reactor from syumai/php-wasm by @syumai in https://github.com/syumai/sandbox-workers/pull/19
- Add standalone sandbox-engines for five languages and automate npm releases by @syumai in https://github.com/syumai/sandbox-workers/pull/20

## [v0.2.1](https://github.com/syumai/sandbox-workers/compare/v0.2.0...v0.2.1) - 2026-12-26

### Other changes
- Allow release.yml to publish an existing tag via workflow_dispatch by @syumai in https://github.com/syumai/sandbox-workers/pull/4
- Pin the deploy templates to v0.2.0 by @syumai in https://github.com/syumai/sandbox-workers/pull/6
- Re-pin the deploy templates automatically after each release by @syumai in https://github.com/syumai/sandbox-workers/pull/7
- Update workspace and template dependencies and migrate docs to Blume 2 by @syumai in https://github.com/syumai/sandbox-workers/pull/9
- Update SpiderMonkey and Python Wasm runtimes to v0.3.0 by @syumai in https://github.com/syumai/sandbox-workers/pull/10
- Upgrade Perl to 5.44.0 using the wasm64 runtime by @syumai in https://github.com/syumai/sandbox-workers/pull/11
- Use Cloudflare CLI for Playground development and deployment by @syumai in https://github.com/syumai/sandbox-workers/pull/12
- Use Cloudflare CLI for source templates and generated Workers by @syumai in https://github.com/syumai/sandbox-workers/pull/13
- Move workspace builds, testing and checks to Vite+ and pnpm 12 by @syumai in https://github.com/syumai/sandbox-workers/pull/14
- Replace Wrangler with Cloudflare Vite plugin v2 by @syumai in https://github.com/syumai/sandbox-workers/pull/15

## [v0.2.0](https://github.com/syumai/sandbox-workers/compare/v0.1.0...v0.2.0) - 2026-09-14

### Features
- Add @sandbox-workers/interpreter and move the runtime Workers onto it by @syumai in https://github.com/syumai/sandbox-workers/pull/3

## [v0.1.0](https://github.com/syumai/sandbox-workers/commits/v0.1.0) - 2026-09-08

Initial release of the `@sandbox-workers` packages on npm.

- `@sandbox-workers/javascript`, `@sandbox-workers/python`, `@sandbox-workers/perl`, `@sandbox-workers/ruby`: deployable Wasm sandbox runtime Workers with fuel metering, memory limits, and no network access, called through Cloudflare Service Bindings.
- `@sandbox-workers/core`: typed client (`runCode`, `getSandbox`) and the `Sandbox` Durable Object for stateful sandboxes: code contexts that keep interpreter state across calls (JavaScript, Python, Perl) and a `/workspace` file system shared by every context in a sandbox.
- `@sandbox-workers/cli`: `sandbox-workers init` scaffolds one private runtime Worker per language, optionally in stateless mode.
- Releases are automated with tagpr and published with npm trusted publishing.
