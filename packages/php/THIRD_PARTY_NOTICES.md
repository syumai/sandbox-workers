# Third-party notices

The original adapter is MIT licensed. See LICENSE and the bundled licenses directory.

- PHP 8.6.1 and Zend Engine. See LICENSE.txt for the upstream license.
- [syumai/php-wasm](https://github.com/syumai/php-wasm/tree/0c2f562094b7a36485635b04dca39e2fd60d8e39) supplies the prebuilt php-wasi.wasm reactor. The build verifies its SHA-256 and instruments it for fuel and memory limits.
- Wasmify v0.8.0 provides the generated service bindings. See wasmify.txt.
- See the bundled notices for PCRE2, Lexbor, timelib, uriparser, libavifinfo and TSRM.
- Shared interpreter dependencies include browser_wasi_shim and fflate. See WASI-MIT.txt and FFLATE.txt.
