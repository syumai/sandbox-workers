# Third-party notices

This product includes PHP software, freely available from <http://www.php.net/software/>.
This product includes the Zend Engine, freely available at http://www.zend.com
The Zend Engine is freely available at http://www.zend.com

The original adapter is MIT licensed. See LICENSE and the bundled licenses directory.

- PHP 8.5.14 and Zend Engine. See LICENSE.txt (PHP License 3.01) and Zend-LICENSE.txt (Zend Engine License 2.00).
- [PHP Playground](https://github.com/glassmonkey/php-playground/tree/ac012dee580d831af344d0c2288d9aeb80fab145), Apache-2.0. See php-playground.txt. The Web SAPI and build recipe are adapted to compile the official PHP 8.5.14 release with 64 MiB initial memory. sandbox-workers meters loops and function entries, caps linear memory, and adapts startup, environment handling, virtual filesystem limits and sockets for Workers. See scripts/php/inputs.json for source URLs and checksums.
- Native libraries include libpng, libxml2, libzip, OpenSSL, SQLite and zlib. See the bundled licenses and [SQLite public domain notice](https://www.sqlite.org/copyright.html). The licenses directory also includes notices for components distributed with PHP.
- Shared interpreter dependencies include browser_wasi_shim and fflate. See WASI-MIT.txt and FFLATE.txt.

This is an experimental source integration. Review the [upstream build](https://github.com/glassmonkey/php-playground/blob/ac012dee580d831af344d0c2288d9aeb80fab145/src/wasm/Dockerfile) and bundled extensions before redistribution.
