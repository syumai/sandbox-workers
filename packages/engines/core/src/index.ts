/// <reference lib="esnext.disposable" preserve="true" />

export {
  createSandbox,
  type SandboxEngine,
  type SandboxEvaluator,
} from "./sandbox.js";
import type { Workspace } from "./workspace.js";
export {
  createWorkspace,
  type Workspace,
  type WorkspaceOptions,
} from "./workspace.js";
export {
  ExecutionLimitError,
  MAX_FILE_BYTES,
  WORKSPACE_TAG,
} from "./constants.js";

export interface SandboxOptions {
  env?: Record<string, string>;
  cwd?: string;
  mounts?: Record<string, ReadonlyMount | Workspace>;
  limits?: Partial<ExecutionLimits>;
}

export interface ReadonlyMount {
  readonly: true;
  files: Record<string, Uint8Array>;
}

export interface ExecutionLimits {
  fuel: number;
  codeBytes: number;
  outputBytes: number;
  outputChunks: number;
  resultBytes: number;
  interpreterResponseBytes: number;
}

export type EvaluationResult = { stdout: string; stderr: string } & (
  | { ok: true; value: unknown }
  | { ok: false; error: { name: string; message: string } }
);

export interface Sandbox extends Disposable, AsyncDisposable {
  /** Whether guest variables survive across evaluations. */
  readonly stateful: boolean;
  readonly invalid: boolean;
  evaluate(code: string): Promise<EvaluationResult>;
  close(): void;
}

export class WorkspaceError extends Error {
  code: string;
  // `details` carries extra context fields beyond {path, operation, errno}
  // (e.g. FileTooLargeError's `maxSize`/`actualSize`) for _files to merge
  // into the context it passes to errnoErrorResponse.
  details?: Record<string, unknown>;
  constructor(
    code: string,
    message?: string,
    details?: Record<string, unknown>,
  ) {
    super(message || code);
    this.name = "WorkspaceError";
    this.code = code;
    this.details = details;
  }
}
export type { BundleModule, EngineBundle } from "./bundles.js";
