import { ExecutionLimitError } from "./constants.js";
import {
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

export type SandboxEvaluator = (
  code: string,
  invalidate: () => void,
) => EvaluationResult | Promise<EvaluationResult>;

export interface SandboxEngine {
  readonly id: string;
  readonly stateful: boolean;
  readonly defaultFuel: number;
  initialize(
    options: SandboxOptions,
    limits: ExecutionLimits,
  ): SandboxEvaluator | Promise<SandboxEvaluator>;
}

export async function createSandbox(
  engine: SandboxEngine,
  options: SandboxOptions = {},
): Promise<Sandbox> {
  const limits = executionLimits(engine.defaultFuel, options.limits);
  const evaluate = await engine.initialize(options, limits);
  return managedSandbox(engine.stateful, limits, evaluate);
}

// Drop the callback on disposal so that a retained handle does not keep the
// instance and its linear memory alive. Ruby can yield during initialization.
export function managedSandbox(
  stateful: boolean,
  limits: ExecutionLimits,
  run: SandboxEvaluator | undefined,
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
        const result = await run(code, close);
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
