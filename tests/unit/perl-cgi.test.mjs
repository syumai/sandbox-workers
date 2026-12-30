import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { createSandbox, createWorkspace } from "@sandbox-engines/core";
import { perl } from "@sandbox-engines/perl";
import { exclusiveCgiPrelude } from "@sandbox-engines/perl/legacy-cgi";

const probe = `
  open my $f, "<", "count" or die $!;
  my $lock = flock($f, 2);
  my $mode = chmod 0600, "count";
  my $owner = chown 0, 0, "count";
  my $timer = alarm(2);
  alarm(0);
  join(",", $lock, $mode, $owner, $timer)
`;

for (const writable of [false, true]) {
  test(`Perl CGI prelude requires opt-in (writable=${writable})`, async () => {
    const files = { count: Uint8Array.of(48) };
    const app = writable ? createWorkspace(files) : { readonly: true, files };
    const sandbox = await createSandbox(perl, {
      cwd: "/app",
      mounts: { "/app": app },
    });
    try {
      assert.equal((await sandbox.evaluate(probe)).value, "0,0,1,0");
      assert.equal((await sandbox.evaluate(exclusiveCgiPrelude)).value, 1);
      assert.equal((await sandbox.evaluate(probe)).value, "1,1,1,0");
      assert.equal(
        (await sandbox.evaluate('chmod 0600, "count", "absent"')).value,
        1,
      );
      assert.equal(
        (
          await sandbox.evaluate(
            'open my $f, "<", "count"; close $f; flock($f, 2)',
          )
        ).value,
        0,
      );
      assert.equal(
        (await sandbox.evaluate('open my $f, "<", "count"; flock($f, 0)'))
          .value,
        0,
      );
      if (!writable)
        assert.equal(
          (await sandbox.evaluate('open(my $f, ">", "count") ? 1 : 0')).value,
          0,
        );
    } finally {
      sandbox.close();
    }
  });
}

test("an exclusively hosted legacy CGI counter checks flock and chmod", async () => {
  const app = createWorkspace({ count: Uint8Array.of(48) });
  const sandbox = await createSandbox(perl, {
    cwd: "/app",
    mounts: { "/app": app },
  });
  const counter = `
    open my $f, "+<", "count" or die $!;
    flock($f, 2) or die "lock";
    my $n = <$f> + 1;
    seek $f, 0, 0 or die $!;
    print $f $n;
    close $f or die $!;
    chmod 0600, "count" or die "mode";
    $n
  `;
  try {
    assert.match((await sandbox.evaluate(counter)).error.message, /lock/);
    assert.equal((await sandbox.evaluate(exclusiveCgiPrelude)).value, 1);
    assert.equal((await sandbox.evaluate(counter)).value, 1);
    assert.deepEqual(app.files().count, Uint8Array.of(49));
  } finally {
    sandbox.close();
  }
});
