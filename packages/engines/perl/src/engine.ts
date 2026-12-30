import type { WasmifyContext } from "@sandbox-engines/core/wasmify";
import type { Payload } from "../../shared/result.js";
// The Perl-specific half of the wasmify embedded interpreter: driver
// scripts, envelope parsing, and the `WasmifyDriver` object
// `@sandbox-workers/interpreter/wasmify`'s runWasmify/bootWasmifySession/
// restoreWasmifySession drive. Ported from the Perl branches of
// the pre-split, now-deleted embedded.mjs.
import { invokePerlRaw } from "@sandbox-engines/perl/driver";

const encoder = new TextEncoder();

const hexEncode = (str?: string) =>
  Array.from(encoder.encode(str), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );

const PERL_SESSION_BOOT = `use utf8;
use JSON::PP;
use Cwd qw(getcwd);
sub __sandbox_session_execute {
    # perl_eval installs new capture handles on each invocation.
    binmode(STDOUT, ":utf8");
    binmode(STDERR, ":utf8");
    my ($__sandbox_src_hex, $__sandbox_cwd_hex, $__sandbox_env_hex) = @_;
    my $__sandbox_src = pack("H*", $__sandbox_src_hex);
    utf8::decode($__sandbox_src);
    my $__sandbox_cwd = pack("H*", $__sandbox_cwd_hex);
    utf8::decode($__sandbox_cwd);
    my $__sandbox_env_json = pack("H*", $__sandbox_env_hex);
    utf8::decode($__sandbox_env_json);
    my $__sandbox_env_ref = JSON::PP->new->decode($__sandbox_env_json);
    my %__sandbox_env_utf8;
    for my $__sandbox_key (keys %$__sandbox_env_ref) {
        my $__sandbox_val = $__sandbox_env_ref->{$__sandbox_key};
        utf8::decode($__sandbox_val) unless utf8::is_utf8($__sandbox_val);
        $__sandbox_env_utf8{$__sandbox_key} = $__sandbox_val;
    }
    *ENV = \\%__sandbox_env_utf8;
    eval { chdir($__sandbox_cwd) };
    my $__sandbox_value = eval $__sandbox_src;
    my $__sandbox_err = $@;
    my $__sandbox_envelope;
    if ($__sandbox_err) {
        my $__sandbox_name = ref($__sandbox_err) ? ref($__sandbox_err) : "PerlError";
        my $__sandbox_message = "$__sandbox_err";
        $__sandbox_message =~ s/\\n+$//;
        $__sandbox_envelope = { results => [], error => { name => $__sandbox_name, message => $__sandbox_message, traceback => [] } };
    } else {
        my $__sandbox_ref2 = ref($__sandbox_value);
        my @__sandbox_results;
        if (!defined $__sandbox_value) {
            @__sandbox_results = ();
        } elsif ($__sandbox_ref2 eq 'HASH' || $__sandbox_ref2 eq 'ARRAY') {
            my $__sandbox_ok = eval { JSON::PP->new->allow_nonref->utf8->encode($__sandbox_value); 1 };
            if ($__sandbox_ok) { @__sandbox_results = ({ json => $__sandbox_value }); }
            else { @__sandbox_results = ({ text => "$__sandbox_value" }); }
        } else {
            @__sandbox_results = ({ text => "$__sandbox_value" });
        }
        $__sandbox_envelope = { results => \\@__sandbox_results, error => undef };
    }
    $__sandbox_envelope->{cwd} = getcwd();
    return JSON::PP->new->allow_nonref->utf8->encode($__sandbox_envelope);
}
"booted"`;

// Both native values and Worker envelopes use the same bridge and stream limits.
export function capturePerl(
  { instance, handle, host }: WasmifyContext,
  code: string,
  responseBytes?: number,
) {
  const out = invokePerlRaw(instance, handle, code, responseBytes);
  if (out.stdout) host.capture("log", out.stdout);
  if (out.stderr) host.capture("error", out.stderr);
  return out;
}

function evaluatePerlRaw(ctx: WasmifyContext, code: string) {
  const out = capturePerl(ctx, code);
  if (!out.ok) throw new Error(out.error || "Perl execution failed");
  if (typeof out.value !== "string") throw new Error("Invalid Perl envelope");
  return out.value;
}

/** The Perl `WasmifyDriver` (see `@sandbox-workers/interpreter/wasmify`). */
export const perlDriver = {
  memory64: true,
  initMethod: "w_0_16",
  sessionBoot: PERL_SESSION_BOOT,
  evaluate(ctx: WasmifyContext, code: string) {
    return evaluatePerlRaw(ctx, code);
  },
  sessionExecute(ctx: WasmifyContext, { code, cwd, envVars }: Payload) {
    const call = `__sandbox_session_execute('${hexEncode(code)}', '${hexEncode(cwd)}', '${hexEncode(JSON.stringify(envVars ?? {}))}')`;
    const value = evaluatePerlRaw(ctx, call);
    const envelope = JSON.parse(value);
    return {
      results: envelope.results,
      error: envelope.error ?? undefined,
      cwd: envelope.cwd,
    };
  },
  runOnce(ctx: WasmifyContext, { code }: Payload) {
    // %ENV entries come back as raw bytes; utf8::decode-ing them in place
    // trips Perl's "Wide character in setenv" warning on the next write-back
    // magic, so build a plain (non-magical) hash and alias *ENV to it.
    // Decoded %ENV values and "use utf8" literals are Perl character strings
    // (not bytes); without an encoding layer on STDOUT/STDERR, printing them
    // warns ("Wide character in print") and can write the wrong bytes. Set
    // the layer once so every print of a character string is UTF-8 encoded
    // exactly once, consistently with JSON::PP's own ->utf8 encode below.
    const driverCode = `use utf8;
binmode(STDOUT, ':encoding(UTF-8)');
binmode(STDERR, ':encoding(UTF-8)');
my %__sandbox_env = %ENV;
for my $__sandbox_key (keys %__sandbox_env) { utf8::decode($__sandbox_env{$__sandbox_key}); }
*ENV = \\%__sandbox_env;
use JSON::PP;
my $__sandbox_value = eval { do {
${code}
} };
my $__sandbox_err = $@;
my $__sandbox_envelope;
if ($__sandbox_err) {
  my $__sandbox_name = ref($__sandbox_err) ? ref($__sandbox_err) : "PerlError";
  my $__sandbox_message = "$__sandbox_err";
  $__sandbox_message =~ s/\\n+$//;
  $__sandbox_envelope = { results => [], error => { name => $__sandbox_name, message => $__sandbox_message, traceback => [] } };
} else {
  my $__sandbox_ref = ref($__sandbox_value);
  my @__sandbox_results;
  if (!defined $__sandbox_value) {
    @__sandbox_results = ();
  } elsif ($__sandbox_ref eq 'HASH' || $__sandbox_ref eq 'ARRAY') {
    my $__sandbox_ok = eval { JSON::PP->new->allow_nonref->utf8->encode($__sandbox_value); 1 };
    if ($__sandbox_ok) {
      @__sandbox_results = ({ json => $__sandbox_value });
    } else {
      @__sandbox_results = ({ text => "$__sandbox_value" });
    }
  } else {
    @__sandbox_results = ({ text => "$__sandbox_value" });
  }
  $__sandbox_envelope = { results => \\@__sandbox_results, error => undef };
}
JSON::PP->new->allow_nonref->utf8->encode($__sandbox_envelope);`;
    const out = capturePerl(ctx, driverCode);
    if (!out.ok)
      return {
        results: [],
        error: { name: "PerlError", message: out.error, traceback: [] },
      };
    if (typeof out.value !== "string") throw new Error("Invalid Perl envelope");
    return JSON.parse(out.value);
  },
};
