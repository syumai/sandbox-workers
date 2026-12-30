# Third-party notices

The Worker and standalone engine bundle CRuby 4.1.0, the Wasmify bridge,
selected standard library files and static extensions from
[syumai/ruby-wasm](https://github.com/syumai/ruby-wasm/tree/e96a8755a134ef87778f4ec980ab1d334fa4af9f).
The pre-metered `ruby-worker.wasm` and `ruby-stdlib.zip` are verified against
the SHA-256 digests in `scripts/runtime-sources.json`.

See `licenses/upstream/` for the upstream MIT license, Ruby and BSD terms,
Wasmify license, and notices for the bundled components and WASI toolchain.
The host also uses browser_wasi_shim (MIT OR Apache-2.0) and fflate (MIT).
Their license texts are in `licenses/`. The adapter is MIT licensed.
