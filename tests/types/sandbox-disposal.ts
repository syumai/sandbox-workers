import { createSandbox, type SandboxEngine } from "@sandbox-engines/core";
import { javascript } from "@sandbox-engines/javascript";
import { perl } from "@sandbox-engines/perl";
import { php } from "@sandbox-engines/php";
import { python } from "@sandbox-engines/python";
import { ruby } from "@sandbox-engines/ruby";

const engines: SandboxEngine[] = [javascript, perl, php, python, ruby];

export async function checkDisposal() {
  for (const engine of engines) {
    using first = await createSandbox(engine);
    await using second = await createSandbox(engine);
    const stateful: boolean = first.stateful;
    if (stateful !== second.stateful)
      throw new Error("Inconsistent stateful flag");
  }
}
