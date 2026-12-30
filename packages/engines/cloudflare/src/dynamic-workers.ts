import { resolveBundleModules } from "@sandbox-engines/core/bundles";
import type { EngineBundle } from "@sandbox-engines/core";

type LoaderModule =
  | { js: string }
  | { wasm: WebAssembly.Module | ArrayBuffer }
  | { data: ArrayBuffer };

/** Resolve the portable bundle graph into a Worker Loader module map. */
export function modulesFor(
  ...bundles: EngineBundle[]
): Record<string, LoaderModule> {
  const modules: Record<string, LoaderModule> = Object.create(null);
  for (const [path, mod] of Object.entries(resolveBundleModules(...bundles))) {
    switch (mod.kind) {
      case "javascript":
        modules[path] = { js: mod.source };
        break;
      case "wasm":
        modules[path] = { wasm: mod.module };
        break;
      case "data":
        modules[path] = { data: mod.bytes };
        break;
      default:
        throw new Error(`Unsupported module type at ${path}`);
    }
  }
  return modules;
}
