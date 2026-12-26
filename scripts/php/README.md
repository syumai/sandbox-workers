# PHP WASI build

The Worker uses the WASI reactor from [syumai/php-wasm](https://github.com/syumai/php-wasm/tree/b8e912bd994ade4bca59ed6fafdd455a1cca46b0). The pinned revision ships PHP 8.5.0. Our [patch](wasi.patch) selects the official PHP 8.5.14 tarball and checksum, updates the upstream smoke test, sets the Embed SAPI defaults for sandboxed execution, and bounds output capture at 32 KiB.

Normal builds unpack `engine/php/php.wasm.gz`, verify its SHA-256 against `scripts/runtime-sources.json`, and instrument it with Binaryen. Only maintainers refreshing the artifact need Git, Make, Go, Bash, curl, Python 3, shasum and the upstream build toolchain. The upstream tools script installs Wasmify, buf (if missing) and the WASI SDK in the build directory.

Run from the repository root.

```sh
node scripts/php/build.mjs
node scripts/fetch-languages.mjs
node --stack-size=4096 scripts/meter-languages.mjs php
pnpm run build:packages
pnpm test
```

When upgrading, verify the tarball digest against [PHP release metadata](https://www.php.net/releases/index.php?json), review the upstream changes and licenses, and update the version in the patch, tests, metadata and docs. Commit the compressed reactor, runtime manifest and generated engine-build.json together.
