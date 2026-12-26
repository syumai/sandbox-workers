// Use PHP's tokenizer so quoted semicolons, comments and nested blocks do not
// split statements. Parse the rewritten script before evaluating it exactly once.
export function driver(code) {
  const hex = Array.from(new TextEncoder().encode(code), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return String.raw`
ini_set('open_basedir', '/tmp');
ini_set('memory_limit', '48M');
function sandbox_script($source) {
    $source = preg_replace('/^\s*<\?php\b/i', '', $source);
    $tokens = token_get_all('<?php ' . $source);
    $offset = -6;
    $depth = 0;
    $start = $last = null;
    foreach ($tokens as $token) {
        [$kind, $text] = is_array($token) ? $token : [0, $token];
        if ($kind === T_CLOSE_TAG) {
            if (trim(substr($source, $offset + strlen($text))) !== '') {
                throw new ParseError('Expected a single PHP script without inline HTML');
            }
            $source = substr($source, 0, $offset);
            break;
        }
        if (!in_array($kind, [T_OPEN_TAG, T_WHITESPACE, T_COMMENT, T_DOC_COMMENT], true)) {
            if ($depth === 0 && $text === ';') {
                $start = null;
            } else {
                if ($start === null) $last = $start = $offset;
                if (in_array($text, ['(', '[', '{'], true) ||
                    in_array($kind, [T_CURLY_OPEN, T_DOLLAR_OPEN_CURLY_BRACES, T_ATTRIBUTE], true)) ++$depth;
                if (in_array($text, [')', ']', '}'], true)) --$depth;
                if ($depth === 0 && $text === '}') $start = null;
            }
        }
        $offset += strlen($text);
    }
    $source .= "\n;";
    if ($last !== null) {
        $candidate = substr_replace($source, 'return ', $last, 0);
        try {
            token_get_all('<?php ' . $candidate, TOKEN_PARSE);
            return $candidate;
        } catch (ParseError $ignored) {
            // A statement such as echo cannot be returned.
        }
    }
    return $source;
}
try {
    $value = (static function () {
        return eval(sandbox_script(hex2bin('${hex}')));
    })();
    $result = json_encode(['value' => $value], JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE, 128);
} catch (Throwable $e) {
    $result = json_encode(['name' => get_class($e), 'message' => $e->getMessage()], JSON_INVALID_UTF8_SUBSTITUTE);
}
file_put_contents('/tmp/result.json', $result);
`;
}
