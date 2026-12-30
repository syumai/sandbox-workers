export type BundleModule =
  | { readonly kind: "javascript"; readonly source: string }
  | { readonly kind: "wasm"; readonly module: WebAssembly.Module | ArrayBuffer }
  | { readonly kind: "data"; readonly bytes: ArrayBuffer };

export interface EngineBundle {
  readonly name: string;
  readonly version: string;
  /** Path relative to the child application's module root. */
  readonly entrypoint: string;
  readonly modules: Readonly<Record<string, BundleModule>>;
  readonly dependencies: readonly EngineBundle[];
}

/** Resolve the portable bundle graph into a flat module map. */
export function resolveBundleModules(
  ...bundles: EngineBundle[]
): Record<string, BundleModule> {
  const modules: Record<string, BundleModule> = Object.create(null);
  const owners = new Map<string, string>();
  const seen = new Set<EngineBundle>();
  const versions = new Map<string, string>();
  function visit(bundle: EngineBundle) {
    if (seen.has(bundle)) return;
    seen.add(bundle);
    const { name, version, entrypoint } = bundle;
    const previous = versions.get(name);
    if (previous !== undefined && previous !== version)
      throw new Error(
        `Incompatible versions of ${name}: ${previous} and ${version}. Install the same version for all engines.`,
      );
    versions.set(name, version);
    if (
      !Object.hasOwn(bundle.modules, entrypoint) ||
      bundle.modules[entrypoint].kind !== "javascript"
    )
      throw new Error(
        `${name}@${version} is missing JavaScript entrypoint ${entrypoint}`,
      );
    for (const dep of bundle.dependencies) visit(dep);
    for (const [path, mod] of Object.entries(bundle.modules)) {
      if (
        path.includes("\\") ||
        path.split("/").some((part) => !part || part === "." || part === "..")
      )
        throw new Error(`Invalid module path "${path}" in ${name}@${version}`);
      const owner = owners.get(path);
      if (owner !== undefined) {
        // Two physical copies of core can have distinct identities.
        const existing = modules[path];
        if (
          owner === name &&
          mod.kind === "javascript" &&
          existing.kind === "javascript" &&
          existing.source === mod.source
        )
          continue;
        throw new Error(
          `Conflicting module "${path}" in ${owner} and ${name}. Supply a single copy of each bundle.`,
        );
      }
      owners.set(path, name);
      modules[path] = mod;
    }
  }
  for (const bundle of bundles) visit(bundle);
  return modules;
}
