import { Directory, File } from "@bjorn3/browser_wasi_shim";
import { ExecutionLimitError, MAX_FILE_BYTES } from "./constants.js";
import { WorkspaceDirectory, WorkspaceFile } from "./files.js";
import type { ReadonlyMount } from "./index.js";

type Files = Record<string, Uint8Array>;
const roots = new WeakMap<Workspace, Directory>();
const brand = Symbol("workspace mount");

export interface Workspace {
  readonly [brand]: true;
  /** Copy current file contents, keyed by relative path. */
  files(): Files;
}

function seed(files: Files, maxFileBytes?: number): Directory {
  const directory = () =>
    maxFileBytes === undefined
      ? new Directory(new Map())
      : new WorkspaceDirectory(new Map(), maxFileBytes);
  const dir = directory();
  for (const [name, data] of Object.entries(files)) {
    const parts = name.split("/");
    if (
      parts.some(
        (part) => !part || part === "." || part === ".." || part.includes("\0"),
      )
    )
      throw new Error("Invalid file path: " + name);
    let parent = dir;
    for (const part of parts.slice(0, -1)) {
      if (!parent.contents.has(part)) parent.contents.set(part, directory());
      const child = parent.contents.get(part);
      if (!(child instanceof Directory))
        throw new Error("File path conflict: " + name);
      parent = child;
    }
    const leaf = parts.at(-1)!;
    if (parent.contents.has(leaf))
      throw new Error("File path conflict: " + name);
    if (!(data instanceof Uint8Array))
      throw new TypeError("Expected Uint8Array for " + name);
    if (maxFileBytes !== undefined && data.byteLength > maxFileBytes)
      throw new ExecutionLimitError("Filesystem limit exceeded");
    parent.contents.set(
      leaf,
      maxFileBytes === undefined
        ? new File(data, { readonly: true })
        : new WorkspaceFile(data, { maxFileBytes }),
    );
  }

  return dir;
}

export interface WorkspaceOptions {
  /** Maximum size in bytes of each file, including initial files. Defaults to 1 MiB. */
  maxFileBytes?: number;
}

export function createWorkspace(
  files: Files = {},
  { maxFileBytes = MAX_FILE_BYTES }: WorkspaceOptions = {},
): Workspace {
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes < 1)
    throw new RangeError("maxFileBytes must be a positive safe integer");
  const root = seed(files, maxFileBytes);
  const workspace: Workspace = {
    [brand]: true,
    files() {
      const entries: [string, Uint8Array][] = [];
      const pending: [string, Directory][] = [["", root]];
      while (pending.length) {
        const [prefix, dir] = pending.pop()!;
        for (const [name, child] of dir.contents) {
          const path = prefix + name;
          if (child instanceof Directory) pending.push([path + "/", child]);
          else if (child instanceof File)
            entries.push([path, new Uint8Array(child.data)]);
        }
      }
      return Object.fromEntries(entries);
    },
  };
  roots.set(workspace, root);
  return workspace;
}

export function mountDirectory(mount: ReadonlyMount | Workspace): Directory {
  if ("readonly" in mount && mount.readonly === true) return seed(mount.files);
  const root = roots.get(mount as Workspace);
  if (!root)
    throw new TypeError(
      "Expected a read-only mount or createWorkspace() result",
    );
  return root;
}
