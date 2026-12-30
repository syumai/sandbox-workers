// Stateless-mode runtime Worker fixture for tests/integration/stateless.mjs: exports
// only `default` from @sandbox-workers/javascript (no `Interpreter` Durable
// Object class), so this Worker can be deployed without a durable_objects
// binding/migration -- mirroring what the CLI's --stateless flag
// (packages/workers/cli/bin/cli.mjs) generates for a non-ruby runtime, e.g.
// javascript.js. See docs/sandbox-1-0-design.md, "Ruby" / stateless
// deployments.
export { default } from "@sandbox-workers/javascript";
