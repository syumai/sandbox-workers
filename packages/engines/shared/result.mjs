import { openWasmifySession } from "@sandbox-engines/core/wasmify";
import { ExecutionLimitError } from "@sandbox-engines/core";

export function checkOptions(options, { mounts = false, cwd = false } = {}) {
  if (!mounts && options.mounts !== undefined)
    throw new TypeError("This engine does not support mounts");
  if (!cwd && options.cwd !== undefined)
    throw new TypeError("This engine does not support cwd");
  if (options.limits?.interpreterResponseBytes !== undefined)
    throw new TypeError(
      "This engine does not support interpreterResponseBytes overrides",
    );
}

export function evaluation(outcome, limits, output) {
  const { error, results = [], logs } = outcome;
  if (!output) {
    if (logs.stdout.length + logs.stderr.length > limits.outputChunks)
      throw new ExecutionLimitError("Output limit exceeded");
    output = { stdout: logs.stdout.join("\n"), stderr: logs.stderr.join("\n") };
  }
  if (error)
    return {
      ok: false,
      error: { name: error.name, message: error.message },
      ...output,
    };
  const [entry] = results;
  const value =
    entry && Object.hasOwn(entry, "json") ? entry.json : entry?.text;
  return { ok: true, value, ...output };
}

export function directSession(
  module,
  archive,
  driver,
  options,
  limits,
  settings = {},
) {
  const session = openWasmifySession(module, archive, driver, {
    fuel: limits.fuel,
    mounts: options.mounts,
    outputBytes: limits.outputBytes,
    outputChunks: limits.outputChunks,
    ...settings,
  });
  const envVars = { ...options.env };
  let cwd = options.cwd ?? "/";
  return (code, invalidate) => {
    const outcome = session.execute({
      code,
      envVars,
      cwd,
      direct: true,
    });
    if (session.invalid) invalidate();
    cwd = outcome.cwd ?? cwd;
    return evaluation(outcome, limits, session.output);
  };
}
