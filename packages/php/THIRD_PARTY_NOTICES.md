# Third-party notices

This product includes PHP software, freely available from <http://www.php.net/software/>.
This product includes the Zend Engine, freely available at http://www.zend.com
The Zend Engine is freely available at http://www.zend.com

The original adapter is MIT licensed. See LICENSE and the bundled licenses directory.

- PHP 8.5.14 and Zend Engine. See LICENSE.txt (PHP License 3.01) and Zend-LICENSE.txt (Zend Engine License 2.00).
- [syumai/php-wasm](https://github.com/syumai/php-wasm/tree/b8e912bd994ade4bca59ed6fafdd455a1cca46b0) supplies the WASI build and Embed SAPI bridge. We update the PHP source, sandbox defaults and output limit in scripts/php/wasi.patch and instrument the binary for fuel and memory limits.
- Wasmify v0.8.0 provides the generated service bindings. See wasmify.txt.
- See the bundled notices for PCRE2, Lexbor, timelib, uriparser, libavifinfo and TSRM.
- Shared interpreter dependencies include browser_wasi_shim and fflate. See WASI-MIT.txt and FFLATE.txt.
