import { php } from "@codemirror/lang-php";
import phpHello from "../examples/php/hello.php?raw";
import phpWords from "../examples/php/words.php?raw";
import phpTemplate from "../examples/php/template.php?raw";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { StreamLanguage } from "@codemirror/language";
import { python } from "@codemirror/lang-python";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import pyHello from "../examples/python/hello.py?raw";
import pyStdlib from "../examples/python/stdlib.py?raw";
import plHello from "../examples/perl/hello.pl?raw";
import plRegex from "../examples/perl/regex.pl?raw";
import rbHello from "../examples/ruby/hello.rb?raw";
import rbEnumerable from "../examples/ruby/enumerable.rb?raw";
import { EditorView, basicSetup } from "codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";
import { keymap } from "@codemirror/view";
import hello from "../examples/hello.js?raw";
import modern from "../examples/modern-javascript.js?raw";
import transform from "../examples/data-transform.js?raw";
import intl from "../examples/intl.js?raw";
import typescript from "../examples/typescript.ts?raw";
import "./style.css";
const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "sandbox-workers-playground-v2";
const MAX_CELLS = 50;
const TABS = ["result", "console", "raw", "workspace"];
const javascriptExamples = [
  { name: "Hello, sandbox", code: hello, envVars: { NAME: "world" } },
  { name: "Modern JavaScript", code: modern, envVars: {} },
  {
    name: "Transform data",
    code: transform,
    envVars: { WORDS: "Books,Tools,Books,Books,Tools" },
  },
  { name: "Intl formatting", code: intl, envVars: {} },
  { name: "TypeScript", code: typescript, envVars: { NAME: "world" } },
];
const library = {
  javascript: javascriptExamples,
  python: [
    { name: "Hello, Python", code: pyHello, envVars: { NAME: "world" } },
    {
      name: "Standard library",
      code: pyStdlib,
      envVars: { WORDS: "hello,world,hello" },
    },
  ],
  perl: [
    { name: "Hello, Perl", code: plHello, envVars: { NAME: "world" } },
    {
      name: "Regular expressions",
      code: plRegex,
      envVars: { WORDS: "hello,world,hello,perl" },
    },
  ],
  php: [
    { name: "Hello, PHP", code: phpHello, envVars: { NAME: "world" } },
    {
      name: "Word counts",
      code: phpWords,
      envVars: { WORDS: "php,wasm,php,workers" },
    },
    {
      name: "HTML template",
      code: phpTemplate,
      envVars: { ITEMS: "PHP, WebAssembly, Tea & coffee" },
    },
  ],
  ruby: [
    { name: "Hello, Ruby", code: rbHello, envVars: { NAME: "world" } },
    {
      name: "Enumerable",
      code: rbEnumerable,
      envVars: { WORDS: "ruby,wasm,hi,workers" },
    },
  ],
};
const envNames = {
  javascript: "process.env",
  python: "os.environ",
  perl: "$ENV",
  php: "getenv",
  ruby: "ENV",
};
const clientSnippets = {
  javascript: "const x = Number(process.env.X);\nx ** 2",
  python: 'import os\nx = int(os.environ["X"])\nx ** 2',
  perl: "my $x = $ENV{X};\n$x ** 2",
  php: '(int) getenv("X") ** 2;',
  ruby: 'x = ENV["X"].to_i\nx ** 2',
};
// REPL SNIPPETS: one-liners inserted into the prompt on click (never
// auto-evaluated). The first entry in each list is the declaration
// template that fills the prompt on REPL entry / runtime switch — see
// fillReplPrompt().
const snippetLibrary = {
  ruby: [
    "count = 1",
    "count += 1",
    "count * 10",
    "def double(n) = n * 2",
    "double(count)",
  ],
  javascript: [
    "var count = 1; count",
    "count += 1",
    "count * 10",
    "const greet = (name) => `Hello, ${name}!`",
    'greet("REPL")',
  ],
  python: [
    "count = 1\ncount",
    "count += 1",
    "count * 10",
    'def greet(name): return "Hello, " + name + "!"',
    'greet("REPL")',
  ],
  php: [
    "$count = 1;",
    "$count += 1;",
    "$count * 10",
    'function greet($name) { return "Hello, $name!"; }',
    'greet("REPL")',
  ],
  perl: [
    "our $count = 1;",
    "$count += 1;",
    "$count * 10",
    'sub greet { "Hello, $_[0]!" }',
    'greet("REPL")',
  ],
};
// After evaluating the starter line, offer a repeatable example in the
// prompt. The user still explicitly runs each line.
const increments = {
  ruby: "count += 1",
  javascript: "count += 1",
  python: "count += 1\ncount",
  perl: "$count += 1;",
  php: "$count += 1;",
};
const syntax = new Compartment();
// Mode-specific editor keymap (Enter / ArrowUp / ArrowDown), only active in
// REPL mode — see replKeymapExtension() below.
const replKeys = new Compartment();
const phpWithHtml = php();
const modes = {
  javascript: javascript({ typescript: true }),
  python: python(),
  perl: StreamLanguage.define(perl),
  php: php({ plain: true }),
  ruby: StreamLanguage.define(ruby),
};
let language = "javascript",
  examples = library.javascript;
let selected = 0,
  tab = "result",
  response,
  busy = false;
const drafts = new Map();
const param = new URLSearchParams(location.search).get("language");

let saved;
try {
  saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
} catch {}
// The Script-mode draft, kept separately from whatever the editor currently
// displays. In REPL mode the editor shows the prompt (a snippet or the
// user's in-progress line), never this draft; entering REPL saves the
// editor's current content here, and leaving REPL restores it. The
// persisted `code` field in local storage is always this draft (see
// persist()), never the REPL prompt.
let scriptDraft = typeof saved?.code === "string" ? saved.code : hello;
// REPL mode: line-at-a-time evaluation against a durable sandbox code context.
// `sessionIds` maps each language to one Playground-generated sandbox id, persisted
// (under `sandboxIds`; the old `sessionIds` key is ignored) so the same
// browser reuses it across visits. `cells` maps a session id to its last
// MAX_CELLS REPL log entries: {id, code, status, response, resultText,
// stdout, stderr, isError, durationMs}. A compact form (without `response`
// and without any still-pending entry) is persisted per session id so a
// reload keeps the REPL history visible.
let userMode =
  saved?.mode === "session" || saved?.mode === "repl" ? "repl" : "script";
let sessionIds =
  saved?.sandboxIds &&
  typeof saved.sandboxIds === "object" &&
  !Array.isArray(saved.sandboxIds)
    ? { ...saved.sandboxIds }
    : {};
let cellSeq = 0;
let cells = {};
if (
  saved?.cells &&
  typeof saved.cells === "object" &&
  !Array.isArray(saved.cells)
) {
  for (const [sid, list] of Object.entries(saved.cells)) {
    if (!Array.isArray(list)) continue;
    cells[sid] = list
      .filter((c) => c && typeof c.code === "string")
      .slice(-MAX_CELLS)
      .map((c) => ({
        id: ++cellSeq,
        code: c.code,
        status: "done",
        response: undefined,
        resultText: typeof c.resultText === "string" ? c.resultText : "",
        stdout: Array.isArray(c.stdout) ? c.stdout : [],
        stderr: Array.isArray(c.stderr) ? c.stderr : [],
        isError: !!c.isError,
        durationMs: typeof c.durationMs === "number" ? c.durationMs : undefined,
      }));
  }
}
// Per-session-id UI state (not persisted): which cell is shown in the result
// pane, and whether the log should keep following the newest cell.
let selectedCellId = {};
let followLatest = {};
// Per-session-id: whether the File API is enabled for that sandbox, learned
// from GET / (SandboxInfo.fileApi). Unknown sessions default to true.
const sessionFileApi = {};
for (const [sid, list] of Object.entries(cells)) {
  followLatest[sid] = true;
  selectedCellId[sid] = list.length ? list[list.length - 1].id : undefined;
}
// REPL prompt history (ArrowUp/ArrowDown). historyCursor indexes into the
// current session's cell codes; historyDraft holds the in-progress text that
// was showing before history navigation started.
let historyCursor = null;
let historyDraft = "";
let historyRecalling = false;
let workspaceOpenPath = null;
// Bumped whenever the "current run" identity changes (language switch, New
// session, Reset). In-flight requests started before a bump must not touch
// shared UI (status/metrics/response/display) once it no longer matches —
// see run(), runScript() and runReplCell().
let generation = 0;
function effectiveMode() {
  return !snippetLibrary[language] ? "script" : userMode;
}
function newSessionId() {
  return `pg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
function sessionIdFor(lang) {
  if (!sessionIds[lang]) {
    sessionIds[lang] = newSessionId();
    persist();
  }
  return sessionIds[lang];
}

// ---- REPL keymap ------------------------------------------------------
// Tiny "does this obviously continue?" heuristic: unbalanced brackets, or a
// trailing ':' (Python block header), '\' (line continuation) or ','
// (unfinished argument/tuple list). Anything else submits on Enter.
function needsContinuation(code) {
  let depth = 0;
  for (const ch of code) {
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
  }
  if (depth > 0) return true;
  const trimmed = code.trimEnd();
  return (
    trimmed.endsWith(":") || trimmed.endsWith("\\") || trimmed.endsWith(",")
  );
}
function replEnterHandler(view) {
  const code = view.state.doc.toString();
  if (!code.trim()) return false;
  if (needsContinuation(code)) return false;
  submitReplLine();
  return true;
}
function atFirstLine(view) {
  const sel = view.state.selection.main;
  return sel.empty && view.state.doc.lineAt(sel.head).number === 1;
}
function atLastLine(view) {
  const sel = view.state.selection.main;
  return (
    sel.empty && view.state.doc.lineAt(sel.head).number === view.state.doc.lines
  );
}
function recallHistory(view, code) {
  historyRecalling = true;
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: code },
    selection: { anchor: code.length },
  });
  historyRecalling = false;
}
function historyUp(view) {
  if (!atFirstLine(view)) return false;
  const list = (cells[sessionIdFor(language)] ?? []).map((c) => c.code);
  if (!list.length) return false;
  if (historyCursor === null) {
    historyDraft = view.state.doc.toString();
    historyCursor = list.length - 1;
  } else if (historyCursor > 0) {
    historyCursor--;
  } else {
    return true;
  }
  recallHistory(view, list[historyCursor]);
  return true;
}
function historyDown(view) {
  if (!atLastLine(view)) return false;
  if (historyCursor === null) return false;
  const list = (cells[sessionIdFor(language)] ?? []).map((c) => c.code);
  historyCursor++;
  if (historyCursor >= list.length) {
    recallHistory(view, historyDraft);
    historyCursor = null;
    historyDraft = "";
  } else {
    recallHistory(view, list[historyCursor]);
  }
  return true;
}
function replKeymapExtension() {
  return Prec.highest(
    keymap.of([
      { key: "Enter", run: replEnterHandler },
      { key: "ArrowUp", run: historyUp },
      { key: "ArrowDown", run: historyDown },
    ]),
  );
}

const editor = new EditorView({
  doc: typeof saved?.code === "string" ? saved.code : hello,
  extensions: [
    basicSetup,
    syntax.of(modes.javascript),
    EditorState.transactionExtender.of((tr) => {
      if (language !== "php" || !tr.docChanged) return null;
      const mode = /<\?(?:php\b|=)/i.test(tr.newDoc.toString())
        ? phpWithHtml
        : modes.php;
      return syntax.get(tr.startState) === mode
        ? null
        : { effects: syntax.reconfigure(mode) };
    }),
    replKeys.of([]),
    oneDark,
    EditorView.lineWrapping,
    keymap.of([
      {
        key: "Mod-Enter",
        run: () => {
          if (effectiveMode() === "repl") submitReplLine();
          else run();
          return true;
        },
      },
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        if (!historyRecalling) {
          historyCursor = null;
          historyDraft = "";
        }
        persist();
      }
    }),
  ],
  parent: $("editor"),
});
if (typeof saved?.envVars === "string") $("env-vars").value = saved.envVars;
function compactCells() {
  const out = {};
  for (const [sid, list] of Object.entries(cells)) {
    out[sid] = list
      .filter((c) => c.status !== "pending")
      .map(({ code, resultText, stdout, stderr, isError, durationMs }) => ({
        code,
        resultText,
        stdout,
        stderr,
        isError,
        durationMs,
      }));
  }
  return out;
}
function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        language,
        selected,
        // Always the Script draft — never the REPL prompt, see scriptDraft.
        code:
          effectiveMode() === "repl"
            ? scriptDraft
            : editor.state.doc.toString(),
        envVars: $("env-vars").value,
        mode: userMode,
        sandboxIds: sessionIds,
        cells: compactCells(),
      }),
    );
  } catch {}
}
function selectExample(index) {
  selected = index;
  const e = examples[index];
  $("env-error").hidden = true;
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: e.code },
  });
  $("env-vars").value = JSON.stringify(e.envVars, null, 2);
  $("examples").value = String(index);
  persist();
  clearOutput();
}

function clearOutput() {
  generation++;
  response = undefined;
  $("status").textContent = "Ready";
  updateMetricsFromCell(null);
  selectTab("result");
}
// Fills the REPL prompt with `code` without evaluating it — used both for
// the declaration template (fillReplPrompt) and for SNIPPETS clicks
// from the snippet picker.
function setPromptCode(code) {
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: code },
    selection: { anchor: code.length },
  });
}
function fillReplPrompt(lang) {
  const last = cells[sessionIds[lang]]?.at(-1);
  const starter = snippetLibrary[lang]?.[0];
  const resume =
    last &&
    !last.isError &&
    (last.code === starter || last.code === increments[lang]);
  setPromptCode(resume ? increments[lang] : starter);
}
function enterScriptDraft() {
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: scriptDraft },
  });
}
function renderExamples() {
  const repl = effectiveMode() === "repl";
  $("examples-label-text").textContent = repl ? "Snippet" : "Example";
  const list = repl ? snippetLibrary[language] : examples;
  $("examples").replaceChildren(
    ...list.map((item, i) => new Option(repl ? item : item.name, String(i))),
  );
  if (repl) $("examples").add(new Option("Insert code…", ""), 0);
  $("examples").value = repl ? "" : String(selected);
}
$("examples").onchange = () => {
  const i = $("examples").value;
  if (effectiveMode() === "repl") {
    if (i !== "") setPromptCode(snippetLibrary[language][Number(i)]);
    $("examples").value = "";
  } else selectExample(Number(i));
};

function switchLanguage(next, initial = false) {
  if (!initial) {
    if (next === language) return;
    toggleEnv(false);
    setPane("split");
    drafts.set(language, {
      code:
        effectiveMode() === "repl" ? scriptDraft : editor.state.doc.toString(),
      envVars: $("env-vars").value,
      selected,
    });
  }
  const draft = initial
    ? saved?.language === next && param !== next
      ? saved
      : null
    : drafts.get(next);
  language = next;
  examples = library[next];
  editor.dispatch({ effects: syntax.reconfigure(modes[next]) });
  for (const button of $("languages").children)
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.language === next),
    );
  selected = examples[draft?.selected] ? draft.selected : 0;
  scriptDraft =
    typeof draft?.code === "string" ? draft.code : examples[selected].code;
  $("env-vars").value =
    typeof draft?.envVars === "string"
      ? draft.envVars
      : JSON.stringify(examples[selected].envVars, null, 2);
  renderExamples();
  if (effectiveMode() === "repl") fillReplPrompt(next);
  else enterScriptDraft();
  $("engine").textContent =
    "Wasm · " + $("languages").querySelector('[aria-pressed="true"]').title;
  $("env-name").textContent = envNames[next];
  $("install-command").textContent =
    `pnpm dlx @sandbox-workers/cli init ${next} my-sandbox\ncd my-sandbox\npnpm install\npnpm dry-run\npnpm run deploy`;
  $("binding-command").textContent = `// In worker in cloudflare.config.ts
// Import { bindings, exports } from "cf/config".
env: {
  Sandbox: bindings.durableObject({ worker: "my-app", exportName: "Sandbox" }),
  ${next.toUpperCase()}: bindings.worker({ worker: "sandbox-${next}" }),
},
exports: {
  Sandbox: exports.durableObject({ storage: "sqlite" }),
},`;
  $("client-command").textContent =
    `export { Sandbox } from "@sandbox-workers/core";\n\nimport { getSandbox } from "@sandbox-workers/core";\n\nconst sandbox = getSandbox(env.Sandbox, "user-42");\nconst output = await sandbox.interpreter.runCode(\n  ${JSON.stringify(clientSnippets[next])},\n  { binding: "${next.toUpperCase()}", envVars: { X: "12" } },\n);\n// { results: [{ text: "144" }], ... }`;
  historyCursor = null;
  historyDraft = "";
  clearOutput();
  persist();
  syncModeUI();
}
renderExamples();
$("mode-script").onclick = () => setMode("script");
$("mode-session").onclick = () => setMode("repl");
function toggleEnv(open) {
  if (open && compact.matches) {
    showSession(false);
    setPane("editor");
  }
  $("env-error").hidden = true;
  $("environment").hidden = !open;
  $("env-toggle").setAttribute("aria-expanded", String(open));
}
$("env-toggle").onclick = () => {
  const open = $("environment").hidden;
  toggleEnv(open);
  if (!open) setPane("split");
};
$("env-vars").oninput = () => {
  $("env-error").hidden = true;
  persist();
};
$("reset").onclick = () => {
  toggleEnv(false);
  setPane("split");
  selectExample(selected);
};
$("repl-clear").onclick = () => {
  const sid = sessionIdFor(language);
  cells[sid] = [];
  selectedCellId[sid] = undefined;
  followLatest[sid] = true;
  historyCursor = null;
  historyDraft = "";
  persist();
  renderReplLog(sid, true);
  display();
};
$("run").onclick = run;
function logRow(label, text, isError) {
  const row = document.createElement("div");
  row.className = `log ${isError ? "error" : ""}`;
  const labelEl = document.createElement("span");
  labelEl.textContent = label;
  const textEl = document.createElement("pre");
  textEl.textContent = text;
  row.append(labelEl, textEl);
  return row;
}
function display() {
  if (tab === "workspace") {
    renderWorkspacePanel($("output"));
    return;
  }
  if (effectiveMode() === "repl") {
    displayReplSelection();
    return;
  }
  const out = $("output");
  if (!response) {
    out.textContent = "Run your code to see the result.";
    return;
  }
  out.replaceChildren();
  const pre = document.createElement("pre");
  if (tab === "console") {
    const stdout = response.logs?.stdout ?? [];
    const stderr = response.logs?.stderr ?? [];
    if (!stdout.length && !stderr.length) {
      pre.textContent = "No console output.";
      pre.className = "muted";
      out.append(pre);
    }
    for (const text of stdout) out.append(logRow("stdout", text, false));
    for (const text of stderr) out.append(logRow("stderr", text, true));
  } else if (tab === "raw") {
    pre.textContent = JSON.stringify(response, null, 2);
    out.append(pre);
  } else if (response.error) {
    const { name, message, traceback } = response.error;
    pre.textContent = [`${name}: ${message}`, ...(traceback ?? [])].join("\n");
    pre.className = "error";
    out.append(pre);
  } else {
    const result = response.results?.[0];
    if (!result && language === "php" && response.logs?.stdout?.length) {
      pre.textContent = response.logs.stdout.join("\n");
    } else if (!result) {
      pre.textContent = "No result (the last expression was undefined).";
      pre.className = "muted";
    } else if (result.json !== undefined) {
      pre.textContent = JSON.stringify(result.json, null, 2);
    } else {
      pre.textContent = result.text;
    }
    out.append(pre);
  }
}
function selectTab(name) {
  if ($(name + "-tab").hidden) return;
  tab = name;
  for (const t of TABS)
    $(t + "-tab").setAttribute("aria-selected", String(t === tab));
  display();
  $("output").scrollTop = 0;
}
for (const name of TABS) $(name + "-tab").onclick = () => selectTab(name);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("output").innerText);
    $("copy").textContent = "✓";
    setTimeout(() => ($("copy").textContent = "⧉"), 1500);
  } catch {
    $("status").textContent = "Copy unavailable";
  }
};
function parseEnvVars(text) {
  const value = JSON.parse(text || "{}");
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("envVars must be an object");
  for (const v of Object.values(value))
    if (typeof v !== "string")
      throw new Error("envVars values must be strings");
  return value;
}

function run() {
  if (compact.matches) {
    if (editor.hasFocus) editor.contentDOM.blur();
    $("env-vars").blur();
    toggleEnv(false);
    showSession(false);
    setPane("split");
  }
  if (effectiveMode() === "repl") {
    submitReplLine(true);
    return;
  }
  void runScript();
}

// Stateless "Script" mode: boots a fresh instance per run. `lang` is
// captured up front and used for both the URL and every staleness check, so
// a runtime switch while the request is in flight can never let an older
// response overwrite a newer language's UI.
async function runScript() {
  if (busy) return;
  let envVars;
  try {
    envVars = parseEnvVars($("env-vars").value);
  } catch {
    $("status").textContent = "Invalid env vars JSON";
    toggleEnv(true);
    $("env-error").hidden = false;
    $("env-vars").focus();
    return;
  }
  busy = true;
  $("run").disabled = true;
  $("status").textContent = "Running…";
  $("output").textContent = "Running…";
  const gen = generation;
  const lang = language;
  const code = editor.state.doc.toString();
  const url = `/execute/${lang}`;
  let result;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, envVars }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.headers.get("content-type")?.includes("application/json"))
      throw new Error(`Worker returned HTTP ${res.status}`);
    result = await res.json();
  } catch (error) {
    result = {
      error: { name: error.name, message: error.message, traceback: [] },
      logs: { stdout: [], stderr: [] },
      results: [],
    };
  } finally {
    busy = false;
    $("run").disabled = false;
  }
  if (generation !== gen || language !== lang) return; // a newer run is now current
  response = result;
  $("status").textContent = response.error ? "Execution failed" : "✓ Completed";
  $("log-count").textContent =
    (response.logs?.stdout?.length ?? 0) + (response.logs?.stderr?.length ?? 0);
  $("metrics").children[0].textContent =
    response.durationMs === undefined
      ? "— ms"
      : `${response.durationMs.toFixed(1)} ms`;
  $("metrics").children[1].textContent = response.usage
    ? `${response.usage.fuelConsumed.toLocaleString()} / ${response.usage.fuelLimit.toLocaleString()} fuel`
    : "— fuel";
  display();
  const output = $("output");
  output.scrollTop = 0;
}

// ---- REPL mode --------------------------------------------------------
// Each submitted line runs against the default code context of a per-browser
// sandbox; see apps/workers-docs/content/api/http-api.md for the underlying HTTP contract.

function setMode(next) {
  if (next === effectiveMode()) return;
  toggleEnv(false);
  setPane("split");
  const wasRepl = effectiveMode() === "repl";
  userMode = next;
  const isRepl = effectiveMode() === "repl";
  if (!wasRepl && isRepl) {
    scriptDraft = editor.state.doc.toString();
    fillReplPrompt(language);
  } else if (wasRepl && !isRepl) {
    enterScriptDraft();
  }
  renderExamples();
  clearOutput();
  persist();
  syncModeUI();
}

// Reconciles every mode-dependent bit of the UI with the current language +
// userMode. Called after switchLanguage() and setMode().
function syncModeUI() {
  const stateless = !snippetLibrary[language];
  const isRepl = effectiveMode() === "repl";
  $("mode-script").setAttribute("aria-pressed", String(!isRepl));
  $("mode-session").setAttribute("aria-pressed", String(isRepl));
  $("mode-session").disabled = stateless;
  $("mode-session").title = stateless
    ? "REPL mode is not available for this runtime (sessions aren't supported)"
    : "Evaluate code in a durable, per-browser REPL session";
  $("session-toggle").hidden = !isRepl;
  showSession(false);
  $("session-bar").hidden = !isRepl;
  $("session-strip").hidden = !isRepl;
  updateWorkspaceTabVisibility();
  $("editor-pane").classList.toggle("repl", isRepl);
  $("repl-log").hidden = !isRepl;
  $("reset").hidden = isRepl;
  $("repl-clear").hidden = !isRepl;
  $("run").innerHTML = isRepl ? "▶ Eval" : "▶ Run code <kbd>⌘ ↵</kbd>";
  $("editor").setAttribute(
    "aria-label",
    isRepl ? `${language} REPL prompt` : `${language} code editor`,
  );
  editor.dispatch({
    effects: replKeys.reconfigure(isRepl ? replKeymapExtension() : []),
  });
  if (isRepl) {
    const sid = sessionIdFor(language);
    $("session-id").textContent = sid;
    if (selectedCellId[sid] === undefined) {
      const list = cells[sid] ?? [];
      selectedCellId[sid] = list.length ? list[list.length - 1].id : undefined;
      followLatest[sid] = true;
    }
    renderReplLog(sid, true);
    renderSessionStrip(null);
    void refreshSessionInfo();
  }
  display();
}

function sessionBaseUrl(lang, sid) {
  return `/languages/${lang}/sandboxes/${sid}`;
}

// Shows the Workspace tab only in REPL mode when the current session's File
// API is enabled (or not yet known). Switches away from the workspace tab if
// it becomes hidden while selected.
function updateWorkspaceTabVisibility() {
  const sid = sessionIdFor(language);
  $("workspace-tab").hidden = !(
    effectiveMode() === "repl" &&
    (sessionFileApi[sid] ?? true)
  );
  if ($("workspace-tab").hidden && tab === "workspace") selectTab("result");
}

async function refreshSessionInfo() {
  if (effectiveMode() !== "repl") return;
  const lang = language;
  const sid = sessionIdFor(lang);
  let info = null;
  try {
    const res = await fetch(sessionBaseUrl(lang, sid));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    info = await res.json();
  } catch {
    info = null;
  }
  if (!(language === lang && sessionIds[lang] === sid)) return; // a newer run is now current
  sessionFileApi[sid] = info
    ? info.fileApi !== false
    : (sessionFileApi[sid] ?? true);
  renderSessionStrip(info);
  updateWorkspaceTabVisibility();
  if (tab === "workspace" && (sessionFileApi[sid] ?? true))
    void loadWorkspace();
}

function relativeTime(ts) {
  const diffMs = ts - Date.now();
  if (diffMs <= 0) return "momentarily";
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return "in under a minute";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  return `in ${Math.round(hours / 24)} d`;
}

function renderSessionStrip(info) {
  $("session-id").textContent = sessionIdFor(language);
  if (!info) {
    $("session-executions").textContent = "0";
    $("session-cwd").textContent = "/workspace";
    $("session-snapshot").textContent = "no snapshot yet";
    $("session-expires").textContent = "";
    return;
  }
  const ctx = info.contexts?.[0];
  $("session-executions").textContent = String(ctx?.executions ?? 0);
  $("session-cwd").textContent = ctx?.cwd || "/workspace";
  $("session-snapshot").textContent = ctx?.snapshot
    ? `${ctx.snapshot.pages} snapshot page(s)${ctx.snapshot.stale ? " (stale)" : ""}`
    : "no snapshot yet";
  $("session-expires").textContent =
    typeof info.expiresAt === "number"
      ? `expires ${relativeTime(info.expiresAt)}`
      : "";
}

function resultText(response) {
  if (response.error)
    return `${response.error.name}: ${response.error.message}`;
  const result = response.results?.[0];
  if (!result) return "(no result)";
  return result.json !== undefined ? JSON.stringify(result.json) : result.text;
}

function selectedCellFor(sid) {
  const list = cells[sid] ?? [];
  const cell = list.find((c) => c.id === selectedCellId[sid]);
  return cell ?? list.at(-1);
}

function updateMetricsFromCell(cell) {
  $("log-count").textContent = cell
    ? String((cell.stdout?.length ?? 0) + (cell.stderr?.length ?? 0))
    : "0";
  $("metrics").children[0].textContent =
    cell?.durationMs !== undefined
      ? `${cell.durationMs.toFixed(1)} ms`
      : "— ms";
  $("metrics").children[1].textContent = cell?.response?.usage
    ? `${cell.response.usage.fuelConsumed.toLocaleString()} / ${cell.response.usage.fuelLimit.toLocaleString()} fuel`
    : "— fuel";
}

function displayReplSelection() {
  const sid = sessionIdFor(language);
  const cell = selectedCellFor(sid);
  const out = $("output");
  updateMetricsFromCell(cell);
  if (!cell) {
    out.textContent = "Evaluate a line to see the result.";
    return;
  }
  out.replaceChildren();
  const pre = document.createElement("pre");
  if (tab === "console") {
    const stdout = cell.stdout ?? [];
    const stderr = cell.stderr ?? [];
    if (!stdout.length && !stderr.length) {
      pre.textContent = "No console output.";
      pre.className = "muted";
      out.append(pre);
    }
    for (const text of stdout) out.append(logRow("stdout", text, false));
    for (const text of stderr) out.append(logRow("stderr", text, true));
  } else if (tab === "raw") {
    if (cell.response) {
      pre.textContent = JSON.stringify(cell.response, null, 2);
    } else {
      pre.textContent =
        cell.status === "pending"
          ? "Evaluating…"
          : "No JSON payload available (restored from local storage).";
      pre.className = "muted";
    }
    out.append(pre);
  } else if (cell.status === "pending") {
    pre.textContent = "Evaluating…";
    pre.className = "muted";
    out.append(pre);
  } else if (cell.isError) {
    if (cell.response?.error) {
      const { name, message, traceback } = cell.response.error;
      pre.textContent = [`${name}: ${message}`, ...(traceback ?? [])].join(
        "\n",
      );
    } else {
      pre.textContent = cell.resultText;
    }
    pre.className = "error";
    out.append(pre);
  } else if (!cell.resultText || cell.resultText === "(no result)") {
    pre.textContent = "No result (the last expression was undefined/None).";
    pre.className = "muted";
    out.append(pre);
  } else {
    pre.textContent = cell.resultText;
    out.append(pre);
  }
}

function buildCellElement(sid, cell) {
  const el = document.createElement("div");
  el.className = `repl-cell${cell.isError ? " error" : ""}${
    selectedCellId[sid] === cell.id ? " selected" : ""
  }`;
  const promptRow = document.createElement("div");
  promptRow.className = "repl-cell-prompt";
  const gutter = document.createElement("span");
  gutter.className = "repl-gutter";
  gutter.textContent = "›";
  const code = document.createElement("pre");
  code.className = "repl-code";
  code.textContent = cell.code;
  promptRow.append(gutter, code);
  el.append(promptRow);
  for (const text of cell.stdout ?? []) {
    const line = document.createElement("pre");
    line.className = "repl-stdout";
    line.textContent = text;
    el.append(line);
  }
  for (const text of cell.stderr ?? []) {
    const line = document.createElement("pre");
    line.className = "repl-stderr";
    line.textContent = text;
    el.append(line);
  }
  const resultRow = document.createElement("div");
  resultRow.className = "repl-result";
  if (cell.status === "pending") {
    resultRow.classList.add("pending");
    resultRow.textContent = "… evaluating";
  } else {
    const pre = document.createElement("pre");
    if (cell.isError) {
      if (cell.response?.error) {
        const { name, message, traceback } = cell.response.error;
        pre.textContent = [`${name}: ${message}`, ...(traceback ?? [])].join(
          "\n",
        );
      } else {
        pre.textContent = cell.resultText;
      }
      pre.className = "error";
    } else if (!cell.resultText || cell.resultText === "(no result)") {
      pre.textContent = "(no result)";
      pre.className = "muted";
    } else {
      pre.textContent = `=> ${cell.resultText}`;
      pre.className = "repl-value";
    }
    resultRow.append(pre);
    if (cell.durationMs !== undefined) {
      const dur = document.createElement("span");
      dur.className = "repl-duration";
      dur.textContent = `${cell.durationMs.toFixed(1)} ms`;
      resultRow.append(dur);
    }
  }
  el.append(resultRow);
  el.onclick = () => selectCell(sid, cell.id);
  return el;
}

function renderReplLog(sid, scrollToEnd) {
  const container = $("repl-log");
  if (!container) return;
  const list = cells[sid] ?? [];
  container.replaceChildren();
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "muted repl-empty";
    empty.textContent =
      "Tap Eval to set a counter. Tap again to add 1 in the same session.";
    container.append(empty);
  } else {
    for (const cell of list) container.append(buildCellElement(sid, cell));
  }
  if (scrollToEnd) container.scrollTop = container.scrollHeight;
}

function selectCell(sid, cellId) {
  const list = cells[sid] ?? [];
  selectedCellId[sid] = cellId;
  followLatest[sid] = list.length > 0 && list[list.length - 1].id === cellId;
  renderReplLog(sid, false);
  if (!(effectiveMode() === "repl" && sessionIdFor(language) === sid)) return;
  const cell = list.find((c) => c.id === cellId);
  if (cell) {
    $("status").textContent =
      cell.status === "pending"
        ? "Evaluating…"
        : cell.isError
          ? "Execution failed"
          : "✓ Completed";
  }
  display();
}

function submitReplLine(fromButton = false) {
  if (effectiveMode() !== "repl") return;
  const code = editor.state.doc.toString();
  if (!code.trim()) return;
  let envVars;
  try {
    envVars = parseEnvVars($("env-vars").value);
  } catch {
    $("status").textContent = "Invalid env vars JSON";
    toggleEnv(true);
    $("env-error").hidden = false;
    $("env-vars").focus();
    return;
  }
  const counter =
    code === snippetLibrary[language][0] || code === increments[language];
  setPromptCode(fromButton && counter ? increments[language] : "");
  historyCursor = null;
  historyDraft = "";
  void runReplCell(code, envVars);
  if (!fromButton || !compact.matches) editor.focus();
}

async function runReplCell(code, envVars) {
  const gen = generation;
  const lang = language;
  const sid = sessionIdFor(lang);
  const cell = {
    id: ++cellSeq,
    code,
    status: "pending",
    response: undefined,
    resultText: "",
    stdout: [],
    stderr: [],
    isError: false,
    durationMs: undefined,
  };
  const list = cells[sid] ?? (cells[sid] = []);
  list.push(cell);
  while (list.length > MAX_CELLS) list.shift();
  if (followLatest[sid] !== false) selectedCellId[sid] = cell.id;
  $("status").textContent = "Evaluating…";
  if (language === lang && sessionIds[lang] === sid) {
    renderReplLog(sid, followLatest[sid] !== false);
    if (selectedCellId[sid] === cell.id) display();
  }
  const url = `${sessionBaseUrl(lang, sid)}/execute`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, envVars }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.headers.get("content-type")?.includes("application/json"))
      throw new Error(`Worker returned HTTP ${res.status}`);
    const response = await res.json();
    Object.assign(cell, {
      status: "done",
      response,
      resultText: resultText(response),
      stdout: response.logs?.stdout ?? [],
      stderr: response.logs?.stderr ?? [],
      isError: !!response.error,
      durationMs: response.durationMs,
    });
  } catch (error) {
    Object.assign(cell, {
      status: "done",
      response: undefined,
      resultText: `${error.name}: ${error.message}`,
      stdout: [],
      stderr: [],
      isError: true,
      durationMs: undefined,
    });
  }
  persist();
  if (generation !== gen || language !== lang || sessionIds[lang] !== sid)
    return; // stale
  renderReplLog(sid, followLatest[sid] !== false);
  $("status").textContent = cell.isError ? "Execution failed" : "✓ Completed";
  if (selectedCellId[sid] === cell.id) display();
  void refreshSessionInfo();
}

$("session-new").onclick = async () => {
  generation++;
  const lang = language;
  const old = sessionIds[lang];
  if (old) {
    try {
      await fetch(sessionBaseUrl(lang, old), { method: "DELETE" });
    } catch {}
    delete cells[old];
    delete selectedCellId[old];
    delete followLatest[old];
  }
  sessionIds[lang] = newSessionId();
  const sid = sessionIds[lang];
  cells[sid] = [];
  selectedCellId[sid] = undefined;
  followLatest[sid] = true;
  historyCursor = null;
  historyDraft = "";
  persist();
  workspaceOpenPath = null;
  if (
    effectiveMode() === "repl" &&
    lang === language &&
    editor.state.doc.toString() === increments[lang]
  )
    fillReplPrompt(lang);
  $("status").textContent = "New session started";
  renderReplLog(sid, true);
  renderSessionStrip(null);
  updateWorkspaceTabVisibility();
  display();
  await refreshSessionInfo();
};

$("session-reset").onclick = async () => {
  generation++;
  const lang = language;
  const sid = sessionIdFor(lang);
  try {
    const res = await fetch(`${sessionBaseUrl(lang, sid)}/contexts`);
    const { contexts } = await res.json();
    for (const context of contexts ?? [])
      await fetch(
        `${sessionBaseUrl(lang, sid)}/contexts/${encodeURIComponent(context.id)}`,
        { method: "DELETE" },
      );
  } catch {}
  cells[sid] = [];
  selectedCellId[sid] = undefined;
  followLatest[sid] = true;
  historyCursor = null;
  historyDraft = "";
  persist();
  workspaceOpenPath = null;
  if (
    effectiveMode() === "repl" &&
    lang === language &&
    editor.state.doc.toString() === increments[lang]
  )
    fillReplPrompt(lang);
  $("status").textContent = "Session reset";
  renderReplLog(sid, true);
  display();
  await refreshSessionInfo();
};

// ---- Workspace tab ----------------------------------------------------

async function sessionFilesOp(lang, sid, body) {
  const res = await fetch(`${sessionBaseUrl(lang, sid)}/files`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message ?? `HTTP ${res.status}`);
  return json;
}

function renderWorkspacePanel(out) {
  if (!out.querySelector(".workspace-panel")) {
    out.replaceChildren();
    const panel = document.createElement("div");
    panel.className = "workspace-panel";

    const toolbar = document.createElement("div");
    toolbar.className = "workspace-toolbar";
    const label = document.createElement("span");
    label.className = "section-label";
    label.textContent = "/workspace";
    const refreshBtn = document.createElement("button");
    refreshBtn.id = "workspace-refresh";
    refreshBtn.className = "quiet";
    refreshBtn.textContent = "Refresh";
    refreshBtn.onclick = () => loadWorkspace();
    toolbar.append(label, refreshBtn);

    const list = document.createElement("div");
    list.id = "workspace-list";
    list.className = "workspace-list";

    const newFile = document.createElement("div");
    newFile.className = "workspace-new";
    const newLabel = document.createElement("span");
    newLabel.className = "section-label";
    newLabel.textContent = "New / overwrite file";
    const nameInput = document.createElement("input");
    nameInput.id = "workspace-new-name";
    nameInput.type = "text";
    nameInput.placeholder = "/workspace/notes.txt";
    const contentArea = document.createElement("textarea");
    contentArea.id = "workspace-new-content";
    contentArea.placeholder = "File contents…";
    const saveBtn = document.createElement("button");
    saveBtn.id = "workspace-new-save";
    saveBtn.className = "quiet";
    saveBtn.textContent = "Create / overwrite";
    saveBtn.onclick = () =>
      writeWorkspaceFile(nameInput.value.trim(), contentArea.value);
    newFile.append(newLabel, nameInput, contentArea, saveBtn);

    const view = document.createElement("div");
    view.id = "workspace-file-view";
    view.className = "workspace-file-view";
    view.hidden = true;

    panel.append(toolbar, list, newFile, view);
    out.append(panel);
  }
  void loadWorkspace();
}

async function loadWorkspace() {
  const lang = language;
  const sid = sessionIdFor(lang);
  const list = $("workspace-list");
  if (!list) return;
  list.textContent = "Loading…";
  try {
    const result = await sessionFilesOp(lang, sid, {
      op: "list",
      path: "/workspace",
      recursive: true,
    });
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    renderWorkspaceList(result.files ?? []);
  } catch (error) {
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    list.textContent = `Could not load workspace: ${error.message}`;
  }
}

function renderWorkspaceList(entries) {
  const list = $("workspace-list");
  list.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = "No files yet.";
    list.append(empty);
    return;
  }
  for (const entry of entries) {
    const row = document.createElement("div");
    row.className = "workspace-entry";
    const name = document.createElement("button");
    name.className = "workspace-entry-name";
    name.textContent =
      entry.absolutePath + (entry.type === "directory" ? "/" : "");
    if (entry.type === "file")
      name.onclick = () => openWorkspaceFile(entry.absolutePath);
    else name.disabled = true;
    const size = document.createElement("span");
    size.className = "workspace-entry-size";
    size.textContent = entry.type === "file" ? `${entry.size}B` : "";
    row.append(name, size);
    list.append(row);
  }
}

async function openWorkspaceFile(path) {
  const lang = language;
  const sid = sessionIdFor(lang);
  try {
    const result = await sessionFilesOp(lang, sid, { op: "read", path });
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    workspaceOpenPath = path;
    const view = $("workspace-file-view");
    view.hidden = false;
    view.replaceChildren();
    const heading = document.createElement("div");
    heading.id = "workspace-file-name";
    heading.className = "section-label";
    heading.textContent = path;
    const textarea = document.createElement("textarea");
    textarea.id = "workspace-file-content";
    textarea.value = result.isBinary
      ? "(binary file — editing unsupported)"
      : result.content;
    textarea.disabled = result.isBinary;
    const actions = document.createElement("div");
    actions.className = "workspace-file-actions";
    const saveBtn = document.createElement("button");
    saveBtn.id = "workspace-file-save";
    saveBtn.className = "quiet";
    saveBtn.textContent = "Save";
    saveBtn.disabled = result.isBinary;
    saveBtn.onclick = () => writeWorkspaceFile(path, textarea.value);
    const deleteBtn = document.createElement("button");
    deleteBtn.id = "workspace-file-delete";
    deleteBtn.className = "quiet";
    deleteBtn.textContent = "Delete";
    deleteBtn.onclick = () => deleteWorkspaceFile(path);
    actions.append(saveBtn, deleteBtn);
    view.append(heading, textarea, actions);
  } catch (error) {
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    $("status").textContent = `Could not open ${path}: ${error.message}`;
  }
}

async function writeWorkspaceFile(path, content) {
  if (!path) {
    $("status").textContent = "File name is required";
    return;
  }
  const lang = language;
  const sid = sessionIdFor(lang);
  try {
    await sessionFilesOp(lang, sid, { op: "write", path, content });
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    $("status").textContent = `Saved ${path}`;
    await loadWorkspace();
  } catch (error) {
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    $("status").textContent = `Could not save ${path}: ${error.message}`;
  }
}

async function deleteWorkspaceFile(path) {
  const lang = language;
  const sid = sessionIdFor(lang);
  try {
    await sessionFilesOp(lang, sid, { op: "delete", path });
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    if (workspaceOpenPath === path) {
      workspaceOpenPath = null;
      $("workspace-file-view").hidden = true;
    }
    $("status").textContent = `Deleted ${path}`;
    await loadWorkspace();
  } catch (error) {
    if (!(language === lang && sessionIds[lang] === sid)) return; // stale
    $("status").textContent = `Could not delete ${path}: ${error.message}`;
  }
}

// Use the same controls and editor instance in both layouts. Moving the
// controls also keeps keyboard navigation in visual order.
const compact = matchMedia(
  "(max-width: 800px), (max-height: 500px) and (pointer: coarse)",
);
function setPane(pane) {
  $("workspace").dataset.pane = pane;
  for (const name of ["editor", "output"]) {
    const button = $("expand-" + name);
    button.setAttribute("aria-pressed", String(pane === name));
    button.setAttribute(
      "aria-label",
      pane === name ? "Show code and output" : "Expand " + name,
    );
  }
  editor.requestMeasure();
}
for (const name of ["editor", "output"]) {
  $("expand-" + name).onclick = () => {
    toggleEnv(false);
    showSession(false);
    setPane($("workspace").dataset.pane === name ? "split" : name);
  };
}
function showSession(open) {
  $("results").classList.toggle("show-session", open);
  $("session-toggle").setAttribute("aria-expanded", String(open));
}
$("session-toggle").onclick = () => {
  const open = !$("results").classList.contains("show-session");
  showSession(open);
  setPane(open ? "output" : "split");
};
function layout() {
  if (compact.matches) {
    $("editor-tools").prepend($("mode-toggle"));
    $("actions").prepend($("reset"), $("repl-clear"));
    $("workspace").append($("actions"));
    $("metrics").append($("status"));
  } else {
    $("playground").append($("mode-toggle"));
    $("editor-tools").append($("reset"), $("repl-clear"));
    $("editor-pane").append($("actions"));
    $("output-tools").append($("status"));
  }
  toggleEnv(false);
  showSession(false);
  setPane("split");
}
compact.addEventListener("change", layout);
layout();

for (const key of ["Tab", "(", ")", "[", "]", "{", "}", "=", ";", ":"]) {
  const button = document.createElement("button");
  button.textContent = key;
  button.onpointerdown = (event) => event.preventDefault();
  button.onclick = () => {
    editor.dispatch({
      ...editor.state.replaceSelection(key === "Tab" ? "  " : key),
      scrollIntoView: true,
    });
    editor.focus();
  };
  $("key-row").append(button);
}

function fitKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale !== 1) return;
  // iOS resizes the visual viewport, while Chromium can resize the layout.
  $("app").style.setProperty("--visible-height", viewport.height + "px");
  $("app").style.setProperty("--visible-top", viewport.offsetTop + "px");
  $("app").classList.toggle("keyboard", viewport.height < innerHeight - 100);
}
window.visualViewport?.addEventListener("resize", fitKeyboard);
window.visualViewport?.addEventListener("scroll", fitKeyboard);
fitKeyboard();

fetch("/languages")
  .then((res) => {
    if (!res.ok) throw new Error("Cannot load runtimes");
    return res.json();
  })
  .then(({ languages }) => {
    const enabled = languages.filter(
      ({ id, enabled }) => enabled && Object.hasOwn(library, id),
    );
    if (!enabled.length) throw new Error("No runtimes available");
    $("languages").replaceChildren(
      ...enabled.map(({ id, name, engine }) => {
        const button = document.createElement("button");
        button.dataset.language = id;
        button.title = engine;
        button.textContent = name;
        button.onclick = () => switchLanguage(id);
        return button;
      }),
    );
    const initial = [param, saved?.language, "javascript"].find((id) =>
      enabled.some((lang) => lang.id === id),
    );
    switchLanguage(initial ?? enabled[0].id, true);
  })
  .catch(() => {
    $("status").textContent = "Runtime discovery unavailable";
  });
