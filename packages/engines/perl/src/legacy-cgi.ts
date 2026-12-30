/**
 * Evaluate once before loading a legacy script, only when the host serializes
 * access and enforces permissions. This cannot acquire locks or set modes.
 */
export const exclusiveCgiPrelude = `BEGIN {
  *CORE::GLOBAL::flock = sub (*$) {
    my ($fh, $operation) = @_;
    return 0 unless defined fileno($fh);
    return 0 unless defined $operation && $operation =~ /^(?:1|2|5|6|8|12)\\z/;
    return 1;
  };
  *CORE::GLOBAL::chmod = sub (@) {
    shift;
    return scalar grep { -e $_ } @_;
  };
}
1`;
