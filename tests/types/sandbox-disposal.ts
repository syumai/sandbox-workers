import { createSandbox } from "@sandbox-engines/perl";

export async function checkDisposal() {
  using first = await createSandbox();
  await using second = await createSandbox();
  return [first.invalid, second.invalid];
}
