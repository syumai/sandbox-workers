export const PAGE_BYTES = 65536; // 64 KiB: the Wasm page size.
export function memoryPageCount(memory: WebAssembly.Memory): number {
  return memory.buffer.byteLength / PAGE_BYTES;
}

// Writes a previously-read page's bytes back into `memory` at `page`,
// starting from an already zero-filled instance -- used to replay a
// snapshot's non-zero pages into a freshly instantiated engine.
export function writePage(
  memory: WebAssembly.Memory,
  page: number,
  data: Uint8Array,
): void {
  new Uint8Array(memory.buffer, page * PAGE_BYTES, PAGE_BYTES).set(data);
}
