import type { WasmifyContext } from "@sandbox-engines/core/wasmify";
import type { Payload } from "../../shared/result.js";
import { invoke, ResponseLimitError } from "@sandbox-engines/core/protobuf";
import { ExecutionLimitError } from "@sandbox-engines/core/wasi";

// Keep guest locals in a binding separate from the driver. Returning from
// this already-finished method raises LocalJumpError inside eval.
const boot = `
$LOAD_PATH.unshift("/stdlib", "/stdlib/wasm32-wasi")
require "json"
def __sandbox_binding
  binding
end
module SandboxDriver
  def self.run(input)
    args = JSON.parse(input)
    ENV.replace(args.fetch("envVars"))
    cwd = args["cwd"]
    begin
      Dir.chdir(cwd) if cwd && Dir.pwd != cwd
      value = @scope.eval(args.fetch("code"), "(sandbox)", 1)
      results = []
      unless value.nil?
        if args["direct"] || value.is_a?(Array) || value.is_a?(Hash)
          begin
            JSON.generate(value)
            results << {json: value}
          rescue StandardError
            results << {text: value.inspect}
          end
        else
          results << {text: value.inspect}
        end
      end
      response = {results: results}
    rescue Exception => e
      response = {results: [], error: {name: e.class.name, message: e.message, traceback: e.backtrace || []}}
    end
    response[:cwd] = Dir.pwd if cwd
    [JSON.generate(response)].pack("m0")
  end
end
SandboxDriver.instance_variable_set(:@scope, __sandbox_binding)
Object.send(:remove_const, :ENV)
ENV = {}
nil
`;

const decoder = new TextDecoder();
function evaluate(ctx: WasmifyContext, code: string) {
  let response;
  try {
    response = invoke(ctx.instance, "w_0_1", [
      [1, ctx.handle],
      [2, code],
      [3, "(driver)"],
    ])[1] as Uint8Array;
  } catch (error) {
    if (error instanceof ResponseLimitError)
      throw new ExecutionLimitError("Result limit exceeded");
    throw error;
  }
  const text = decoder.decode(response.subarray(1));
  if (response[0] !== "v".charCodeAt(0))
    throw new Error("Ruby driver failed: " + text);
  return text;
}

// ruby-wasm returns the inspected string. Base64 avoids Ruby-specific
// string escapes and keeps the request separate from executable source.
function execute(
  ctx: WasmifyContext,
  { code, envVars = {}, cwd, direct = false }: Payload,
) {
  const input = Array.from(
    new TextEncoder().encode(JSON.stringify({ code, envVars, cwd, direct })),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const encoded = evaluate(
    ctx,
    `SandboxDriver.run(["${input}"].pack("H*").force_encoding("UTF-8"))`,
  );
  const raw = Uint8Array.from(atob(JSON.parse(encoded)), (c) =>
    c.charCodeAt(0),
  );
  if (raw.length > 65536)
    throw new ExecutionLimitError("Result limit exceeded");
  return JSON.parse(decoder.decode(raw));
}

export const rubyDriver = {
  initMethod: "w_0_2",
  initFields: [],
  sessionBoot: boot,
  evaluate,
  sessionExecute: execute,
  runOnce(ctx: WasmifyContext, payload: Payload) {
    evaluate(ctx, boot);
    return execute(ctx, payload);
  },
};
