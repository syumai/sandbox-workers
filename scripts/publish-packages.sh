#!/usr/bin/env bash
# Validate the complete release before publishing any package. Running without
# --publish prints the ordered plan without accessing npm.
set -euo pipefail
version="${1#v}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid release version: $version" >&2; exit 1; }
packages=()
add_scope() {
  local scope="$1" name file identity
  shift
  for name in "$@"; do
    file="./dist/${scope}-${name}-${version}.tgz"
    identity="$(tar -xOf "$file" package/package.json | node -p 'const p=JSON.parse(require("fs").readFileSync(0,"utf8")); p.name+"@"+p.version')"
    [[ "$identity" == "@$scope/$name@$version" ]] || { echo "Unexpected package $identity in $file" >&2; exit 1; }
    packages+=("@$scope/$name")
  done
}

# Older tags predate the engines scope and the PHP Worker.
engine_version="$(tar -xOf "./dist/sandbox-workers-core-$version.tgz" package/package.json |
  node -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).dependencies?.["@sandbox-engines/core"] ?? ""')"
if [[ -n "$engine_version" ]]; then
  [[ "$engine_version" == "$version" ]] || { echo "Unexpected engine dependency: $engine_version" >&2; exit 1; }
  add_scope sandbox-engines core javascript python perl ruby php
  # A core tarball with portable bundles requires the matching adapter.
  # Inspect the tarball because workflow_dispatch may target an older tag.
  bundles="$(tar -xOf "./dist/sandbox-engines-core-$version.tgz" package/package.json |
    node -p 'Boolean(JSON.parse(require("fs").readFileSync(0,"utf8")).exports?.["./bundle"])')"
  if [[ "$bundles" == true ]]; then
    add_scope sandbox-engines cloudflare
  fi
fi
add_scope sandbox-workers core interpreter javascript python perl ruby
if [[ -n "$engine_version" || -f "./dist/sandbox-workers-php-$version.tgz" ]]; then
  add_scope sandbox-workers php
fi
add_scope sandbox-workers cli

for pkg in "${packages[@]}"; do
  echo "$pkg@$version"
  [[ "${2:-}" == --publish ]] || continue
  if npm view "$pkg@$version" version >/dev/null 2>&1; then
    echo "Already published, skipping"
    continue
  fi
  stem="${pkg#@}"
  npm publish "./dist/${stem/\//-}-$version.tgz" --access public
done
