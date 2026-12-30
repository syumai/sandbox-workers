import { createSandbox, createWorkspace } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";

export async function increment(files) {
  const workspace = createWorkspace(files);
  const sandbox = await createSandbox(perl, {
    mounts: { "/app": workspace },
    cwd: "/app",
  });
  try {
    const result = await sandbox.evaluate(`
      open my $in, "<", "data/count" or die $!;
      my $n = <$in> + 1;
      close $in;
      open my $out, ">", "data/count" or die $!;
      print $out $n;
      close $out or die $!;
      $n
    `);
    if (!result.ok) throw new Error(result.error.message);
  } finally {
    sandbox.close();
  }
  return workspace.files();
}

// Also usable as a workerd module with the package's workerd export.
export default {
  async fetch() {
    const seed = { "data/count": new TextEncoder().encode("40") };
    const saved = await increment(seed);
    const resumed = await increment(saved);
    return new Response(new TextDecoder().decode(resumed["data/count"]));
  },
};
