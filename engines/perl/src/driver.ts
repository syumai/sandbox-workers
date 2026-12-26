import { invoke64 } from "@sandbox-engines/core/protobuf";

const decoder = new TextDecoder();
// Perl 5.44 memory64 bridge. A status byte precedes the scalar and two
// length-prefixed output strings. Worker wrappers always return JSON strings.
export function invokePerlRaw(
  instance: WebAssembly.Instance,
  handle: bigint,
  code: string,
  maxResponseBytes?: number,
) {
  const response = invoke64(
    instance,
    "w_0_8",
    [
      [1, handle],
      [2, code],
    ],
    maxResponseBytes,
  )[1];
  if (!(response instanceof Uint8Array))
    throw new Error("Missing Perl response");
  const bytes = response;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  const byte = () => view.getUint8(offset++);
  function string() {
    const size = view.getUint32(offset, true);
    offset += 4;
    if (size > bytes.byteLength - offset)
      throw new Error("Truncated Perl response");
    const text = decoder.decode(bytes.subarray(offset, offset + size));
    offset += size;
    return text;
  }
  function scalar() {
    switch (byte()) {
      case 0:
        return undefined;
      case 1:
        return Boolean(byte());
      case 2: {
        const n = view.getBigInt64(offset, true);
        offset += 8;
        return Number.isSafeInteger(Number(n)) ? Number(n) : n;
      }
      case 3: {
        const n = view.getFloat64(offset, true);
        offset += 8;
        return n;
      }
      case 4:
        byte();
        return string();
      default:
        throw new TypeError("Only scalar Perl results are supported");
    }
  }
  const status = byte();
  if (status !== 0 && status !== 1)
    throw new Error("Perl exited without returning a result");
  const result =
    status === 1
      ? { ok: false as const, error: string().replace(/\n+$/, "") }
      : { ok: true as const, value: scalar() };
  return { ...result, stdout: string(), stderr: string() };
}
