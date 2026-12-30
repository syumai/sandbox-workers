import {
  ExecutionLimitError,
  type ExecutionLimits,
  type Sandbox,
  type EvaluationResult,
  type SandboxOptions,
} from "./index.js";

const encoder = new TextEncoder();
export function executionLimits(
  fuel: number,
  overrides: SandboxOptions["limits"],
): ExecutionLimits {
  const limits = {
    fuel,
    codeBytes: 65536,
    outputBytes: 32768,
    outputChunks: 200,
    resultBytes: 65536,
    interpreterResponseBytes: 131072,
    ...overrides,
  };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new RangeError("Invalid limit: " + key);
  }
  return limits;
}

type Evaluate = (code: string) => EvaluationResult | Promise<EvaluationResult>;

// Drop the callback on disposal so that a retained handle does not keep the
// instance and its linear memory alive. Ruby can yield during initialization.
export function managedSandbox(
  stateful: boolean,
  limits: ExecutionLimits,
  run: Evaluate | undefined,
): Sandbox {
  let busy = false;
  function close() {
    run = undefined;
  }
  return {
    stateful,
    get invalid() {
      return !run;
    },
    close,
    [Symbol.dispose]: close,
    async [Symbol.asyncDispose]() {
      close();
    },
    async evaluate(code) {
      if (!run) throw new Error("Sandbox closed or invalid");
      if (busy) throw new Error("Sandbox is already evaluating");
      if (encoder.encode(code).length > limits.codeBytes)
        throw new ExecutionLimitError("Code limit exceeded");
      busy = true;
      try {
        const result = await run(code);
        if (
          encoder.encode(result.stdout).length +
            encoder.encode(result.stderr).length >
          limits.outputBytes
        )
          throw new ExecutionLimitError("Output limit exceeded");
        const value = result.ok ? result.value : result.error.message;
        const text =
          typeof value === "string"
            ? value
            : typeof value === "bigint"
              ? value.toString()
              : JSON.stringify(value);
        if (encoder.encode(text).length > limits.resultBytes)
          throw new ExecutionLimitError("Result limit exceeded");
        return result;
      } catch (error) {
        close();
        throw error;
      } finally {
        busy = false;
      }
    },
  };
}
