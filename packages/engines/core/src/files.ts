import { Directory, File, type Inode } from "@bjorn3/browser_wasi_shim";
import {
  ExecutionLimitError,
  MAX_FILE_BYTES,
  WORKSPACE_TAG,
} from "./constants.js";

// Upgrades a plain File/Directory (created by the WASI shim's own
// Directory.create_entry_for_path, e.g. from a guest `mkdir`/`open(O_CREAT)`)
// to our subclass in place, by swapping its prototype. This keeps identity
// (the object already lives in its parent's `contents` map) while giving it
// the workspace tag, the byte-cap enforcement, and `updatedAt` tracking.
function upgrade(entry: Inode, maxFileBytes: number): void {
  if (entry instanceof Directory && !(entry instanceof WorkspaceDirectory)) {
    Object.setPrototypeOf(entry, WorkspaceDirectory.prototype);
    Object.assign(entry, { maxFileBytes });
  } else if (entry instanceof File && !(entry instanceof WorkspaceFile)) {
    Object.setPrototypeOf(entry, WorkspaceFile.prototype);
    Object.assign(entry, { maxFileBytes, updatedAt: Date.now() });
  }
}

export class WorkspaceFile extends File {
  readonly maxFileBytes: number;
  updatedAt: number;
  constructor(
    data: ArrayBuffer | SharedArrayBuffer | Uint8Array | Array<number>,
    options?: Partial<{
      readonly: boolean;
      updatedAt: number;
      maxFileBytes: number;
    }>,
  ) {
    super(data, options);
    this.maxFileBytes = options?.maxFileBytes ?? MAX_FILE_BYTES;
    this.updatedAt = options?.updatedAt ?? Date.now();
  }
  touch(): void {
    this.updatedAt = Date.now();
  }
  // The shim allocates through the open descriptor. Check the end of a
  // sparse write before the host allocates the gap, including after a seek.
  path_open(...args: Parameters<File["path_open"]>) {
    const result = super.path_open(...args);
    const fd = result.fd_obj;
    if (fd) {
      const limit = BigInt(this.maxFileBytes);
      const checkSize = (end: bigint) => {
        if (end > limit)
          throw new ExecutionLimitError("Filesystem limit exceeded");
      };
      const allocate = fd.fd_allocate.bind(fd);
      fd.fd_allocate = (offset, length) => {
        checkSize(offset + length);
        return allocate(offset, length);
      };
      const resize = fd.fd_filestat_set_size.bind(fd);
      fd.fd_filestat_set_size = (size) => {
        checkSize(size);
        return resize(size);
      };
      const pwrite = fd.fd_pwrite.bind(fd);
      fd.fd_pwrite = (data, offset) => {
        checkSize(offset + BigInt(data.length));
        return pwrite(data, offset);
      };
      const write = fd.fd_write.bind(fd);
      fd.fd_write = (data) => {
        checkSize(fd.file_pos + BigInt(data.length));
        return write(data);
      };
    }
    return result;
  }
  // NOTE: the installed @bjorn3/browser_wasi_shim@0.4.2 moved fd_write/
  // fd_pwrite/fd_filestat_set_size off `File` and onto `OpenFile` (the fd
  // wrapper around a File, which tracks its own file_pos); `File` itself no
  // longer declares them, so there is no base implementation left to
  // delegate to via `super`. These overrides are therefore never reached by
  // WASI's own actual read/write path (OpenFile mutates `this.file.data`
  // directly rather than calling back into `File`), but are reimplemented
  // here inline -- mirroring OpenFile's real logic -- rather than a `super`
  // call, so byte-cap enforcement and `updatedAt` tracking still hold if
  // anything ever calls these directly on a WorkspaceFile.
  fd_write(data: Uint8Array): { ret: number; nwritten: number } {
    if (
      !this.readonly &&
      this.data.byteLength + data.byteLength > this.maxFileBytes
    )
      return { ret: 22 /* ERRNO_FBIG */, nwritten: 0 };
    if (this.readonly) return { ret: 8 /* ERRNO_BADF */, nwritten: 0 };
    const merged = new Uint8Array(this.data.byteLength + data.byteLength);
    merged.set(this.data, 0);
    merged.set(data, this.data.byteLength);
    this.data = merged;
    this.touch();
    return { ret: 0, nwritten: data.byteLength };
  }
  fd_pwrite(
    data: Uint8Array,
    offset: bigint,
  ): { ret: number; nwritten: number } {
    if (!this.readonly && Number(offset) + data.byteLength > this.maxFileBytes)
      return { ret: 22 /* ERRNO_FBIG */, nwritten: 0 };
    if (this.readonly) return { ret: 8 /* ERRNO_BADF */, nwritten: 0 };
    if (offset + BigInt(data.byteLength) > BigInt(this.data.byteLength)) {
      const grown = new Uint8Array(Number(offset + BigInt(data.byteLength)));
      grown.set(this.data, 0);
      this.data = grown;
    }
    this.data.set(data, Number(offset));
    this.touch();
    return { ret: 0, nwritten: data.byteLength };
  }
  fd_filestat_set_size(size: bigint): number {
    if (Number(size) > this.maxFileBytes) return 22; /* ERRNO_FBIG */
    if (this.data.byteLength > Number(size)) {
      this.data = this.data.slice(0, Number(size));
    } else {
      const grown = new Uint8Array(Number(size));
      grown.set(this.data, 0);
      this.data = grown;
    }
    this.touch();
    return 0;
  }
}
(WorkspaceFile.prototype as unknown as Record<symbol, boolean>)[WORKSPACE_TAG] =
  true;

export class WorkspaceDirectory extends Directory {
  constructor(
    contents: ConstructorParameters<typeof Directory>[0],
    readonly maxFileBytes = MAX_FILE_BYTES,
  ) {
    super(contents);
  }
  create_entry_for_path(
    path_str: string,
    is_dir: boolean,
  ): { ret: number; entry: Inode | null } {
    const result = super.create_entry_for_path(path_str, is_dir);
    if (result.entry) upgrade(result.entry, this.maxFileBytes);
    return result;
  }
}
(WorkspaceDirectory.prototype as unknown as Record<symbol, boolean>)[
  WORKSPACE_TAG
] = true;
