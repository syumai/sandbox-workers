# Building the PHP engine

The PHP Playground website serves development snapshots. We use its [Web SAPI and Emscripten build recipe](https://github.com/glassmonkey/php-playground/tree/ac012dee580d831af344d0c2288d9aeb80fab145/src/wasm) with the official [PHP 8.5.14 source release](https://www.php.net/releases/8_5_14.php). The Worker adapter remains experimental.

The ordinary build reads the compressed Wasm module and JavaScript loader from `engine/php/`, verifies the decompressed files against `scripts/runtime-sources.json`, and applies the same metering and memory checks as the other Workers. Both files belong to the same build. Keep them together.

## Maintainer rebuild

From the repository root, use Node.js, curl, patch and Docker Buildx with Linux container support.

```sh
node scripts/php/build.mjs
node scripts/fetch-languages.mjs
node --stack-size=4096 scripts/meter-languages.mjs php
pnpm run build:packages
pnpm exec vp test run tests/php.test.mjs tests/conformance.test.mjs
pnpm --dir deploy/php exec cf deploy --dry-run
```

The first command verifies the downloads listed in `inputs.json`, applies `stable.patch` to the upstream Dockerfile, builds the php-artifacts stage, and refreshes both compressed files and their manifest entries. The patch uses the release tarball instead of the rolling PHP branch and sets the initial memory to 64 MiB. It also supplies verified archives for native dependencies and skips the legacy PHP 7 parser toolchain. Build directories are under `engine/.build/`. System packages and build metadata can vary between rebuilds.

When updating PHP, verify the tarball digest against [PHP release metadata](https://www.php.net/releases/index.php?json&version=8.5). Check the licenses, update the version test and runtime metadata, and include the metered engine identity with the artifacts. For a new PHP minor, review the Web SAPI patches and the PHP_VERSION build argument before rebuilding.
