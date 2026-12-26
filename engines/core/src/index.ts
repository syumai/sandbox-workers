// Shared identity across adapters, even when callers use the legacy re-exports.
export const WORKSPACE_TAG: unique symbol = Symbol("workspace");
export const MAX_FILE_BYTES = 1024 * 1024;

export class ExecutionLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExecutionLimitError";
  }
}
