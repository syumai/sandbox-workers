import {
  ErrorCode,
  SandboxError,
  errorCodeForErrno,
  httpStatusForCode,
  type ErrorResponse,
  type OperationType,
} from "./errors.js";

export const MAX_REQUEST_BYTES = 96 * 1024;
/** Session file operations carry up to a 1 MiB file as base64, so they get a larger cap. */
export const MAX_FILES_REQUEST_BYTES = 2 * 1024 * 1024;
export const MAX_CODE_BYTES = 64 * 1024;
const ENV_VAR_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The wire protocol version this build of `@sandbox-workers/core` and the
 * runtime Worker packages speak (see `InterpreterInfo.protocol` below and
 * docs/sandbox-1-0-design.md, "Wire protocol: sandbox Durable Object ->
 * runtime Worker"). Bump this when the protocol changes non-additively.
 */
export const INTERPRETER_PROTOCOL_VERSION = 1;

/**
 * Shape of an interpreter key: the caller-side `Sandbox` Durable Object's
 * own id, sent as the `x-interpreter-key` header (see
 * `INTERPRETER_KEY_HEADER`) and as the RPC `key` argument to
 * `executeInContext`. Shared by every runtime Worker's routing and by the
 * interpreter Durable Object itself.
 */
export const INTERPRETER_KEY_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Header a runtime Worker's `fetch()` sets before forwarding
 * `/interpreters/:key/...` to `env.INTERPRETER.get(...).fetch()` with the
 * prefix stripped (see docs/sandbox-1-0-design.md, "Wire protocol: sandbox
 * Durable Object -> runtime Worker").
 */
export const INTERPRETER_KEY_HEADER = "x-interpreter-key";

/** Maximum number of code contexts a single sandbox/interpreter may hold. */
export const MAX_CONTEXTS = 8;

/**
 * Message for an `/interpreters/:key/*` route (or `executeInContext` RPC
 * call) a runtime Worker can't serve when it has no `INTERPRETER` Durable
 * Object binding (see docs/sandbox-1-0-design.md, "Ruby" / stateless
 * deployments).
 */
export const NO_INTERPRETER_BINDING =
  "Code contexts are not supported: this Worker has no INTERPRETER Durable Object binding";

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface ExecutionRequest {
  code: string;
  envVars?: Record<string, string>;
}

export interface ExecutionLog {
  stdout: string[];
  stderr: string[];
}
export interface ExecutionUsage {
  fuelConsumed: number;
  fuelLimit: number;
  memoryBytes: number;
}
export interface ExecutionError {
  name: string;
  message: string;
  traceback: string[];
  lineNumber?: number;
}
/**
 * Shape of a context's embedded memory-snapshot record, as reported by an
 * interpreter Durable Object (see docs/snapshot-cost-design.md and
 * docs/sandbox-1-0-design.md's `Interpreter`). `pages`/`bytes` are the
 * snapshot's live (non-zero) data; `storedBytes` is its actual on-disk
 * footprint, which is larger because a chunk with any non-zero page is
 * stored whole.
 */
export interface SnapshotInfo {
  build: string;
  pages: number;
  bytes: number;
  storedBytes: number;
  takenAt: number;
  stale: boolean;
}
export interface ExecutionResult {
  code: string;
  logs: ExecutionLog;
  results: Array<{ text?: string; json?: JsonValue }>;
  error?: ExecutionError;
  executionCount?: number;
  // extensions
  language: string;
  engine: string;
  durationMs: number;
  usage?: ExecutionUsage;
  /**
   * Present when the execution ran inside a code context (absent for a
   * stateless run against a `contexts: false` binding). This is the
   * caller-facing `Sandbox` Durable Object's own context row -- it does not
   * carry the `Interpreter`'s `snapshot` record (see
   * `InterpreterExecuteResponse` below); that goes into `getInfo()` instead.
   */
  context?: {
    id: string;
    cwd: string;
    executions: number;
    snapshotMs?: number;
    expiresAt?: number;
  };
}

/**
 * Sent by the `Sandbox` Durable Object on every context execute: the shape
 * of `/workspace`, no contents (see docs/sandbox-1-0-design.md, "Workspace
 * mirror and sync protocol"). Named `InterpreterWorkspaceManifest` rather
 * than `WorkspaceManifest` to avoid a clash with `workspace.ts`'s
 * `WorkspaceManifest` (`{ dirs, files: Record<string, string> }`), whose
 * `files` field holds the same content as this type's `manifest` under a
 * different key -- not the same shape.
 */
export interface InterpreterWorkspaceManifest {
  /** Every directory under /workspace (absolute paths), full list. */
  dirs: string[];
  /** Every file: absolute path -> content hash (`Workspace.hashBytes`). */
  manifest: Record<string, string>;
  /**
   * True when the sandbox's File API is disabled (`SANDBOX_FILE_API=disabled`
   * on the caller's Worker): `dirs`/`manifest` are always empty, `getFiles`
   * always returns `[]`, and the interpreter must reject every guest access
   * to /workspace with EACCES (see `Workspace.disabled`).
   */
  disabled?: boolean;
}

/** One file's contents on the RPC wire: raw bytes, no base64 transcoding. */
export interface WorkspaceFileEntry {
  path: string;
  data: Uint8Array;
  updatedAt: number;
}

/**
 * Callback the `Sandbox` Durable Object passes over RPC to
 * `executeInContext`; the interpreter calls it once, before executing, for
 * the paths whose hash it doesn't hold. Returns only the paths it could
 * read -- unknown paths are omitted, not erroring.
 */
export type GetWorkspaceFiles = (
  paths: string[],
) => WorkspaceFileEntry[] | Promise<WorkspaceFileEntry[]>;

/** Arguments to the runtime Worker entrypoint's `executeInContext` RPC method. */
export interface InterpreterExecuteArgs {
  contextId: string;
  code: string;
  envVars: Record<string, string>;
  workspace: InterpreterWorkspaceManifest;
}

/**
 * The `workspace` field of `executeInContext`'s successful result.
 */
export interface InterpreterSyncResponse {
  /** Full directory list after the run. */
  dirs: string[];
  /** Files created or updated by the run. */
  files: WorkspaceFileEntry[];
  /** Files removed by the run. */
  deleted: string[];
}

/**
 * Result of the `executeInContext` RPC method (runtime Worker entrypoint and
 * interpreter Durable Object). Workers RPC serializes only `name`/`message`/
 * `stack` of a thrown `Error`, which would drop the `code`/`details`/HTTP
 * status the `Sandbox` Durable Object relies on -- so errors are returned as
 * values instead of thrown. `CONTEXT_NOT_FOUND` makes the sandbox drop the
 * registry row and answer 404; every other error is relayed unchanged (same
 * status and body the HTTP protocol would have produced).
 */
export type InterpreterExecuteRpcResult =
  | { ok: true; result: InterpreterExecuteResponse }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * A runtime Worker binding as seen for the context execute path: a Service
 * Binding (`fetch`, used by every other route) that also exposes the
 * `executeInContext` RPC method (Workers RPC promise-pipelines every method
 * call through the binding, so `target.executeInContext(...)` needs no
 * feature probe -- see `Sandbox`'s "Unknown binding" check, which still goes
 * through `fetch` alone). Not declared structurally further than that: a
 * real Service Binding to a Worker exporting a `WorkerEntrypoint` subclass
 * satisfies this at runtime.
 */
export type RuntimeBinding = { fetch(request: Request): Promise<Response> } & {
  executeInContext(
    key: string,
    args: InterpreterExecuteArgs,
    getFiles: GetWorkspaceFiles,
  ): Promise<InterpreterExecuteRpcResult>;
};

/**
 * Body of `GET /interpreter`, served by every runtime Worker without a
 * Durable Object round trip (see docs/sandbox-1-0-design.md). `contexts` is
 * `false` for Ruby and for a Worker deployed without an `INTERPRETER`
 * binding (`--stateless`).
 */
export interface InterpreterInfo {
  language: string;
  engine: string;
  contexts: boolean;
  /**
   * The wire protocol version this runtime Worker speaks (see
   * `INTERPRETER_PROTOCOL_VERSION`). Absent means 1: a runtime Worker built
   * before this field existed.
   */
  protocol?: number;
}

/**
 * The runtime-side `result` of a successful `executeInContext` RPC call
 * (see `InterpreterExecuteRpcResult`): `ExecutionResult`'s fields (minus its
 * caller-facing `context`) plus the interpreter's own `context` (which
 * carries `snapshot`, unlike `ExecutionResult.context`) and the `workspace`
 * diff. See docs/sandbox-1-0-design.md, "Workspace mirror and sync
 * protocol". Consumed by the `Sandbox` Durable Object (`sandbox.ts`), which
 * strips `workspace` and replaces `context`/`executionCount` with its own
 * registry's view before answering the caller.
 */
export interface InterpreterExecuteResponse extends Omit<
  ExecutionResult,
  "context"
> {
  executionCount: number;
  context: {
    id: string;
    cwd: string;
    executions: number;
    snapshotMs?: number;
    snapshot: SnapshotInfo | null;
  };
  workspace: InterpreterSyncResponse;
}

export interface LanguageEngine {
  fetch(request: Request): Promise<Response>;
}

export async function readExecution(
  request: Request,
  options?: {
    /**
     * When given, a `language` key in the body is validated against this
     * runtime via `resolveLanguage` (aliases accepted) instead of being
     * unconditionally rejected. Used by the plain `/execute` route on every
     * runtime Worker.
     */
    runtimeLanguage?: string;
  },
): Promise<ExecutionRequest> {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new ApiError(415, "Content-Type must be application/json");
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES)
    throw new ApiError(413, "Request too large");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "JSON body required");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new ApiError(413, "Request too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(data));
  } catch {
    throw new ApiError(400, "Invalid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(400, "Expected an object");
  const value = body as Record<string, unknown>;
  if ("input" in value)
    throw new ApiError(
      400,
      "input is no longer supported; pass data with envVars",
    );
  if ("language" in value) {
    if (options?.runtimeLanguage === undefined)
      throw new ApiError(
        400,
        "language is no longer supported; the runtime is selected by the Service Binding",
      );
    if (typeof value.language !== "string")
      throw new ApiError(400, "language must be a string");
    // Validates (and normalizes aliases); the resolved value isn't part of
    // ExecutionRequest -- execution always uses the runtime's own engine.
    resolveLanguage(value.language, options.runtimeLanguage);
  }
  if (typeof value.code !== "string" || !value.code.trim())
    throw new ApiError(400, "Non-empty code is required");
  if (new TextEncoder().encode(value.code).length > MAX_CODE_BYTES)
    throw new ApiError(413, "Code exceeds 64 KiB");
  let envVars: Record<string, string> | undefined;
  if (value.envVars !== undefined) {
    if (
      typeof value.envVars !== "object" ||
      value.envVars === null ||
      Array.isArray(value.envVars)
    )
      throw new ApiError(400, "envVars must be an object");
    envVars = {};
    for (const [key, raw] of Object.entries(
      value.envVars as Record<string, unknown>,
    )) {
      if (raw === undefined || raw === null) continue;
      if (typeof raw !== "string")
        throw new ApiError(400, "envVars values must be strings");
      if (!ENV_VAR_KEY.test(key)) continue;
      envVars[key] = raw;
    }
  }
  return { code: value.code, ...(envVars ? { envVars } : {}) };
}

/**
 * Validates an `envVars` object for the interpreter's `executeInContext`
 * path, where it arrives flat and already merged (sandbox envVars +
 * context's own + this call's, computed by the `Sandbox` Durable Object --
 * see docs/sandbox-1-0-design.md, "Env vars"): plain string values only, no
 * null/unset semantics. Stricter than `readExecution`'s lenient envVars
 * handling above (which silently drops invalid keys/values instead of
 * throwing) -- do not use this for `readExecution`'s purpose. Returns `raw`
 * unchanged, or undefined if `raw` itself is undefined.
 */
export function validateEnvVarsObject(
  raw: unknown,
): Record<string, string> | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new ApiError(400, "envVars must be an object");
  for (const value of Object.values(raw as Record<string, unknown>)) {
    if (typeof value !== "string")
      throw new ApiError(400, "envVars values must be strings");
  }
  return raw as Record<string, string>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: ErrorCode = ErrorCode.VALIDATION_FAILED,
    public context: Record<string, unknown> = {},
    public operation?: OperationType,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Normalizes the SDK's language aliases, case-insensitively:
 * `python3`→`python`, `js`/`node`→`javascript`, `ts`→`typescript`. Anything
 * else is only lowercased (an unsupported language is still rejected by
 * `resolveLanguage` below, against the runtime's actual language).
 */
export function normalizeLanguage(requested: string): string {
  const lower = requested.toLowerCase();
  switch (lower) {
    case "python3":
      return "python";
    case "js":
    case "node":
      return "javascript";
    case "ts":
      return "typescript";
    default:
      return lower;
  }
}

/**
 * Resolves a requested language against a runtime's actual language: a
 * context/execution's language must be the runtime language (after alias
 * normalization), or "typescript" when the runtime is "javascript" (the JS
 * engine parses both dialects without a separate mode). Returns the
 * *normalized requested* language unchanged otherwise (so a "typescript"
 * request stays "typescript", distinct from a "javascript" one) — callers
 * that need the runtime's own language for execution/reporting use
 * `runtimeLanguage` directly. `requested` undefined returns `runtimeLanguage`.
 */
export function resolveLanguage(
  requested: string | undefined,
  runtimeLanguage: string,
): string {
  if (requested === undefined) return runtimeLanguage;
  const normalized = normalizeLanguage(requested);
  if (normalized === runtimeLanguage) return normalized;
  if (runtimeLanguage === "javascript" && normalized === "typescript")
    return normalized;
  throw new ApiError(
    400,
    `Unsupported language '${requested}' on this runtime (${runtimeLanguage})`,
  );
}
/**
 * Reads a request body up to `maxBytes`, without validating its shape. Used
 * by callers that forward a JSON body unchanged (the gateway's session
 * routes) rather than parsing an `ExecutionRequest` (see `readExecution`).
 */
export async function readBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  if (Number(request.headers.get("content-length")) > maxBytes)
    throw new ApiError(413, "Request too large");
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ApiError(413, "Request too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

/**
 * Builds the `{ status, body }` an `ErrorResponse` would carry (see
 * docs/sdk-parity-design.md, "Errors"), without wrapping it in a `Response`.
 * Shared by the HTTP path (`errorResponse`, below) and the RPC path
 * (`executeInContext`'s `{ ok: false, status, body }`, see
 * docs/sandbox-1-0-design.md): Workers RPC only serializes `name`/`message`/
 * `stack` off a thrown `Error`, so an RPC method that wants to report
 * `code`/`details`/HTTP status must return them as a plain value instead of
 * throwing, using this same shape.
 */
export function errorBody(error: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  let payload: ErrorResponse;
  if (error instanceof ApiError) {
    payload = {
      code: error.code,
      message: error.message,
      context: error.context,
      httpStatus: error.status,
      timestamp: new Date().toISOString(),
      ...(error.operation !== undefined ? { operation: error.operation } : {}),
    };
  } else if (error instanceof SandboxError) {
    payload = error.errorResponse;
  } else {
    payload = {
      code: ErrorCode.INTERNAL_ERROR,
      message: "Engine execution failed",
      context: {},
      httpStatus: 502,
      timestamp: new Date().toISOString(),
    };
  }
  return {
    status: payload.httpStatus,
    body: payload as unknown as Record<string, unknown>,
  };
}

/** Emits `ErrorResponse` (see docs/sdk-parity-design.md, "Errors"). */
export function errorResponse(error: unknown): Response {
  const { status, body } = errorBody(error);
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

/**
 * Builds the `{ status, body }` an errno `ErrorResponse` would carry -- the
 * `errorBody` counterpart for workspace errno failures (see `errnoErrorResponse`
 * below for the HTTP wrapper and docs/sdk-parity-design.md, "Errors").
 * `codeOverride`, when given, replaces the errno's usual `errorCodeForErrno`
 * mapping (used by `mkdir`, whose failures are always `FILESYSTEM_ERROR` per
 * the SDK, while `context.errno` still carries the Node-style code).
 */
export function errnoErrorBody(
  errno: string,
  message: string,
  context: { path?: string; operation?: OperationType; [key: string]: unknown },
  codeOverride?: ErrorCode,
): { status: number; body: Record<string, unknown> } {
  const code = codeOverride ?? errorCodeForErrno(errno);
  const httpStatus = httpStatusForCode(code);
  const payload: ErrorResponse = {
    code,
    message,
    context: { ...context, errno },
    httpStatus,
    timestamp: new Date().toISOString(),
    ...(context.operation !== undefined
      ? { operation: context.operation }
      : {}),
  };
  return {
    status: httpStatus,
    body: payload as unknown as Record<string, unknown>,
  };
}

/**
 * Builds an `ErrorResponse` for a workspace errno (see
 * docs/sdk-parity-design.md, "Errors"). Used by the runtime Durable Object
 * to report filesystem failures without depending on `ApiError`/`SandboxError`.
 */
export function errnoErrorResponse(
  errno: string,
  message: string,
  context: { path?: string; operation?: OperationType; [key: string]: unknown },
  codeOverride?: ErrorCode,
): Response {
  const { status, body } = errnoErrorBody(
    errno,
    message,
    context,
    codeOverride,
  );
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}
