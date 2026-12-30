import type { Payload } from "../../shared/result.js";
function hex(code: string) {
  return Array.from(new TextEncoder().encode(code), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// Snapshots also retain PHP functions. Install the new helper alongside
// sandbox_script in contexts saved before mixed templates were supported.
export const scriptHelper = String.raw`
if (!function_exists('sandbox_script_v2')) {
// Use PHP's tokenizer so quoted semicolons, comments and nested blocks do not
// split statements. Parse the rewritten script before evaluating it exactly once.
function sandbox_script_v2($source) {
    // eval starts in PHP mode. Prefer a valid snippet when a tag appears
    // inside a string, comment or heredoc. TOKEN_PARSE never runs user code.
    if (preg_match('/^\s*<\?php\b/i', $source, $opening)) {
        if ($source[0] !== '<') $indented = $source;
        $source = substr($source, strlen($opening[0]));
    } elseif (preg_match('/<\?(?:php(?=\s|$)|=)/i', $source)) {
        try {
            token_get_all('<?php ' . $source . "\n;", TOKEN_PARSE);
        } catch (ParseError $ignored) {
            // The closing tag consumes one newline. Preserve the template's own.
            return "?>\n" . $source;
        }
    }
    $tokens = token_get_all('<?php ' . $source);
    $offset = -6;
    $depth = 0;
    $start = $last = null;
    foreach ($tokens as $token) {
        [$kind, $text] = is_array($token) ? $token : [0, $token];
        if ($kind === T_CLOSE_TAG) {
            if (trim(substr($source, $offset + strlen($text))) !== '') {
                // Keep all blocks together, including control flow across tags.
                return isset($indented) ? "?>\n" . $indented : $source;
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
}
`;

// Install helpers once per interpreter. Evaluate at top level so PHP owns
// the variables, references and declarations across cells.
export function boot(path: string) {
  return String.raw`
ini_set('open_basedir', '${path}');
ini_set('memory_limit', '48M');
${scriptHelper}
function sandbox_prepare($cwd, $env) {
    clearstatcache(true);
    if ($cwd !== '') @chdir($cwd);
    foreach (getenv() as $key => $_) {
        putenv($key);
        unset($_SERVER[$key]);
    }
    $_ENV = json_decode($env, true, 32, JSON_THROW_ON_ERROR);
    foreach ($_ENV as $key => $val) {
        putenv("$key=$val");
        $_SERVER[$key] = $val;
    }
}
function sandbox_result($fields) {
    $json = json_encode($fields + ['cwd' => getcwd()], JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE, 128);
    while (ob_get_level() && @ob_end_flush()) {}
    echo "\0", $json;
}
`;
}

export function driver({ code, cwd = "", envVars = {} }: Payload) {
  // JSON escapes NUL. The last NUL separates binary stdout from the result.
  return String.raw`
try {
    sandbox_prepare(hex2bin('${hex(cwd)}'), hex2bin('${hex(JSON.stringify(envVars))}'));
    sandbox_result(['value' => eval(sandbox_script_v2(hex2bin('${hex(code)}')))]);
} catch (Throwable $__sandbox_error) {
    sandbox_result(['name' => get_class($__sandbox_error), 'message' => $__sandbox_error->getMessage()]);
    unset($__sandbox_error);
}
`;
}
