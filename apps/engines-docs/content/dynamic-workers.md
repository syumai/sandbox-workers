---
title: Cloudflare Dynamic Workers
description: Pass one or more engines to a child Worker through a Worker Loader binding.
---

Install the Cloudflare adapter and the languages your parent Worker needs. Use matching versions of the packages that provide the `/bundle` exports.

```sh
npm install @sandbox-engines/cloudflare @sandbox-engines/perl @sandbox-engines/ruby
```

## Parent Worker

Configure a [Worker Loader binding](https://developers.cloudflare.com/dynamic-workers/api-reference/) named `LOADER` with `bindings.workerLoader()` in your cf configuration. The parent uses the same Wasm and binary module handling as [a regular workerd build](/workerd). Vite's `?raw` import reads the child as source.

```js
import { modulesFor } from "@sandbox-engines/cloudflare/dynamic-workers";
import { bundle as perl } from "@sandbox-engines/perl/bundle";
import { bundle as ruby } from "@sandbox-engines/ruby/bundle";
import child from "./sandbox.js?raw";

const modules = modulesFor(perl, ruby);

export default {
  async fetch(request, env) {
    const worker = env.LOADER.load({
      compatibilityDate: "2026-11-01",
      mainModule: "sandbox.js",
      modules: { ...modules, "sandbox.js": child },
      globalOutbound: null,
    });
    return worker.getEntrypoint().fetch(request);
  },
};
```

For a cached Worker, pass the same definition through `env.LOADER.get("sandbox-v1", () => definition)`. Choose a new cache key when the child code or assets change. The parent controls bindings, outbound access, limits and caching.

## Child Worker

Save this file as `sandbox.js`. The stable paths relative to a root entry point are `./sandbox-engines/core/index.js` and `./sandbox-engines/<language>/index.js`. Each language exports its named engine.

```js
import { createSandbox } from "./sandbox-engines/core/index.js";
import { perl } from "./sandbox-engines/perl/index.js";
import { ruby } from "./sandbox-engines/ruby/index.js";

async function run(engine, code) {
  const sandbox = await createSandbox(engine, { limits: { fuel: 100_000_000 } });
  try {
    return await sandbox.evaluate(code);
  } finally {
    sandbox.close();
  }
}

export default {
  async fetch() {
    return Response.json([await run(perl, "1 + 2"), await run(ruby, "3 + 4")]);
  },
};
```

To ship only Perl, remove both Ruby imports and its call, then use `modulesFor(perl)`. Check the parent upload size with `cf deploy --dry-run`. Each selected language includes its own Wasm and any required standard library.

## Bundle resolution

Each language's `/bundle` declares a dependency on `@sandbox-engines/core/bundle`. The adapter includes core once so workspaces and engines share the same module identity. It rejects conflicting paths and different versions of the same package. Reserve the `sandbox-engines/` prefix for these modules.

For another host, import `resolveBundleModules` from `@sandbox-engines/core/bundles`. It returns portable JavaScript, Wasm and data descriptors. Regular engine imports omit the generated child sources.
