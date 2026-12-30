# @sandbox-engines/cloudflare

Convert portable engine bundles to Cloudflare Worker Loader modules. Install this adapter and only the language packages you need.

```ts
import { modulesFor } from "@sandbox-engines/cloudflare/dynamic-workers";
import { bundle as perl } from "@sandbox-engines/perl/bundle";

const modules = modulesFor(perl);
```

Spread this map into the modules of a Worker Loader definition alongside your own main module. In the child, import `createSandbox` from `./sandbox-engines/core/index.js` and `perl` from `./sandbox-engines/perl/index.js`. See the [Dynamic Workers guide](https://sandbox-engines.syumai.dev/dynamic-workers/).
