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

function seed(files: Files, writable: boolean): Directory {
  const dir = writable
    ? new WorkspaceDirectory(new Map())
    : new Directory(new Map());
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
      if (!parent.contents.has(part))
        parent.contents.set(
          part,
          writable
            ? new WorkspaceDirectory(new Map())
            : new Directory(new Map()),
        );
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
    if (writable && data.byteLength > MAX_FILE_BYTES)
      throw new ExecutionLimitError("Filesystem limit exceeded");
    parent.contents.set(
      leaf,
      writable ? new WorkspaceFile(data) : new File(data, { readonly: true }),
    );
  }

  return dir;
}

export function createWorkspace(files: Files = {}): Workspace {
  const root = seed(files, true);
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
  if ("readonly" in mount && mount.readonly === true)
    return seed(mount.files, false);
  const root = roots.get(mount as Workspace);
  if (!root)
    throw new TypeError(
      "Expected a read-only mount or createWorkspace() result",
    );
  return root;
}
