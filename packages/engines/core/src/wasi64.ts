import { MAX_FILE_BYTES } from "./constants.js";
import { WorkspaceFile } from "./files.js";
import { OpenFile, type WASI } from "@bjorn3/browser_wasi_shim";

// wasmify v0.7.3 widens every preview1 argument to i64, including fds.
// Delegate path operations to the existing gated imports. The layouts of
// size_t, iovec, prestat and environment pointers need explicit conversion.
export function adaptMemory64(
  wasi: WASI,
  imports: any,
  disabled: () => boolean,
  mountFds: ReadonlyMap<string, number>,
) {
  const base = imports.wasi_snapshot_preview1;
  const memory = () => wasi.inst.exports.memory.buffer;
  const view = () => new DataView(memory());
  const badFd = 8,
    nosys = 52,
    denied = 2;
  // host_fs.cc aliases the first preopen (3) to avoid fd reuse.
  const fd = (n: number) => (n === 0x7ffffff0 ? 3 : n);
  const preopens = wasi.fds.length;
  const allowed: Record<string, (...args: any[]) => number> = {};
  for (const name of Object.keys(base)) allowed[name] = () => nosys;
  for (const name of [
    "fd_fdstat_get",
    "fd_filestat_get",
    "fd_tell",
    "fd_sync",
    "fd_prestat_dir_name",
    "path_filestat_get",
    "path_unlink_file",
    "path_remove_directory",
  ])
    allowed[name] = (n, ...args) =>
      base[name](fd(Number(n)), ...args.map(Number));
  allowed.path_readlink = () => 28; // EINVAL: the virtual filesystem contains no symlinks.
  // Remember provenance across calls. An open file can outlive the
  // execution that opened it, and the caller may disable the workspace.
  const workspaceFiles = new Set<number>();
  allowed.fd_close = (n) => {
    const descriptor = Number(n);
    if (descriptor < preopens) return badFd;
    workspaceFiles.delete(descriptor);
    return base.fd_close(descriptor);
  };
  allowed.fd_seek = (n, offset, whence, out) =>
    base.fd_seek(Number(n), offset, Number(whence), Number(out));
  allowed.clock_time_get = (id, precision, out) =>
    base.clock_time_get(Number(id), precision, Number(out));
  allowed.random_get = (ptr, size) =>
    base.random_get(Number(ptr), Number(size));
  const workspaceFd = mountFds.get("workspace") ?? -1;
  allowed.path_open = (
    n,
    flags,
    path,
    len,
    mode,
    rights,
    inherited,
    opts,
    out,
  ) => {
    const dir = fd(Number(n));
    const err = base.path_open(
      dir,
      Number(flags),
      Number(path),
      Number(len),
      Number(mode),
      rights,
      inherited,
      Number(opts),
      Number(out),
    );
    if (!err && (dir === workspaceFd || workspaceFiles.has(dir)))
      workspaceFiles.add(view().getUint32(Number(out), true));
    return err;
  };
  allowed.path_rename = (n, p, l, dest, q, m) =>
    base.path_rename(
      fd(Number(n)),
      Number(p),
      Number(l),
      fd(Number(dest)),
      Number(q),
      Number(m),
    );
  allowed.fd_prestat_get = (n, out) => {
    const p = Number(out);
    const err = base.fd_prestat_get(Number(n), p);
    if (!err)
      view().setBigUint64(p + 8, BigInt(view().getUint32(p + 4, true)), true);
    return err;
  };
  allowed.environ_sizes_get = (count, len) => {
    const err = base.environ_sizes_get(Number(count), Number(len));
    for (const p of [count, len])
      view().setBigUint64(
        Number(p),
        BigInt(view().getUint32(Number(p), true)),
        true,
      );
    return err;
  };
  allowed.environ_get = (ptr, data) => {
    const p = Number(ptr);
    // Expand backward so the 64-bit entries never overwrite unread offsets.
    const err = base.environ_get(p, Number(data));
    const v = view();
    for (let i = wasi.env.length - 1; i >= 0; i--)
      v.setBigUint64(p + i * 8, BigInt(v.getUint32(p + i * 4, true)), true);
    return err;
  };
  allowed.fd_readdir = (n, p, len, cookie, out) => {
    const err = base.fd_readdir(
      Number(n),
      Number(p),
      Number(len),
      cookie,
      Number(out),
    );
    if (!err)
      view().setBigUint64(
        Number(out),
        BigInt(view().getUint32(Number(out), true)),
        true,
      );
    return err;
  };
  for (const op of ["fd_read", "fd_write"])
    allowed[op] = (n, ptr, count, out) => {
      const file = wasi.fds[Number(n)];
      if (!file) return badFd;
      if (disabled() && workspaceFiles.has(Number(n))) return denied;
      const v = view();
      let total = 0;
      for (let i = 0; i < Number(count); i++) {
        const p = Number(ptr) + 16 * i;
        const buf = new Uint8Array(
          memory(),
          Number(v.getBigUint64(p, true)),
          Number(v.getBigUint64(p + 8, true)),
        );
        let used;
        if (op === "fd_read") {
          const { ret, data } = file.fd_read(buf.length);
          if (ret) return ret;
          buf.set(data);
          used = data.length;
        } else {
          if (file instanceof OpenFile) {
            const limit =
              file.file instanceof WorkspaceFile
                ? file.file.maxFileBytes
                : MAX_FILE_BYTES;
            if (file.file_pos + BigInt(buf.length) > BigInt(limit)) return 22; // EFBIG
          }
          const { ret, nwritten } = file.fd_write(buf);
          if (ret) return ret;
          used = nwritten;
        }
        total += used;
        if (used < buf.length) break;
      }
      v.setBigUint64(Number(out), BigInt(total), true);
      return 0;
    };
  imports.wasi_snapshot_preview1 = allowed;

  // The extension uses negative errno. Leave processes, native modules,
  // sockets and host filesystem operations unavailable.
  const ext = imports.wasip1_posix_extension;
  for (const name of Object.keys(ext)) ext[name] = () => -nosys;
  ext.host_numbering = () => 0;
  ext.proc_ids = (out: bigint) => {
    [1, 0, 1000, 1000, 1000, 1000].forEach((id, i) =>
      view().setUint32(Number(out) + 4 * i, id, true),
    );
    return 0;
  };
  ext.proc_signal_ignored = () => 0;
  ext.proc_signal_register = () => 0;
  ext.proc_chdir = () => 0; // libc validates the directory and tracks cwd.
  ext.fd_cloexec = (_n: number, _set: number, _value: number, out: bigint) => {
    view().setUint32(Number(out), 0, true);
    return 0;
  };
  function mount(ptr: bigint, len: number) {
    const raw = new Uint8Array(memory(), Number(ptr), len);
    const slash = raw.indexOf(47);
    const name = new TextDecoder().decode(
      raw.subarray(0, slash < 0 ? len : slash),
    );
    const n = mountFds.get(name);
    if (n === undefined) return null;
    const skip = slash < 0 ? len : slash + 1;
    return { n, path: Number(ptr) + skip, length: len - skip };
  }
  ext.path_open_mode = (
    flags: number,
    p: bigint,
    len: number,
    mode: number,
    rights: bigint,
    opts: number,
    _permissions: number,
    out: bigint,
  ) => {
    const dir = mount(p, len);
    if (!dir) return -44;
    return -allowed.path_open(
      dir.n,
      flags,
      dir.path,
      dir.length,
      mode,
      rights,
      0n,
      opts,
      Number(out),
    );
  };
  ext.path_create_directory_mode = (p: bigint, len: number) => {
    const dir = mount(p, len);
    if (!dir) return -44;
    return -base.path_create_directory(dir.n, dir.path, dir.length);
  };
}
