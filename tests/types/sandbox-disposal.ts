import type { SandboxFactory } from "@sandbox-engines/core";
import { createSandbox as javascript } from "@sandbox-engines/javascript";
import { createSandbox as perl } from "@sandbox-engines/perl";
import { createSandbox as php } from "@sandbox-engines/php";
import { createSandbox as python } from "@sandbox-engines/python";
import { createSandbox as ruby } from "@sandbox-engines/ruby";

const factories: SandboxFactory[] = [javascript, perl, php, python, ruby];

export async function checkDisposal() {
  for (const createSandbox of factories) {
    using first = await createSandbox();
    await using second = await createSandbox();
    const stateful: boolean = first.stateful;
    if (stateful !== second.stateful)
      throw new Error("Inconsistent stateful flag");
  }
}
