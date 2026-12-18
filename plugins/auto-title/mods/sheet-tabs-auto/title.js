// Zero-daemon smart title resolution for Herdr desktop mods.
// Combines per-agent OSC title unframing, command-echo & noise filtering,
// path/URI stripping, OSC 7501 report.msg caching, and non-agent tab naming
// (editors, SSH/mosh, working directory + shortened Git branch).

export const REPORT_TITLES_KEY = "agent.reportTitles";
export const SEP = " › ";
const DEFAULT_BRANCH_MAX = 12;

const GENERIC_TITLES = new Set([
  // Shells & terminals
  "sh",
  "bash",
  "zsh",
  "fish",
  "dash",
  "ksh",
  "csh",
  "tcsh",
  "nu",
  "nushell",
  "pwsh",
  "powershell",
  "windows powershell",
  "cmd",
  "elvish",
  "xonsh",
  "shell",
  "terminal",
  // Runtimes
  "node",
  "deno",
  "bun",
  "python",
  "python3",
  "ruby",
  "perl",
  "java",
  // Agents naming themselves instead of their task
  "agy",
  "antigravity",
  "pi",
  "claude",
  "claude code",
  "codex",
  "opencode",
  "omp",
  "gemini",
  "grok",
  "grok build",
  "hermes",
  "crush",
  "goose",
  "kimi",
  "kiro",
  "dsh",
  "dsh-tui",
  "deepseek harness",
  "agent",
  "coding agent",
]);

const SHELL_NAMES = new Set([
  "sh",
  "bash",
  "zsh",
  "fish",
  "dash",
  "ksh",
  "csh",
  "tcsh",
  "nu",
  "nushell",
  "pwsh",
  "powershell",
  "cmd",
  "elvish",
  "xonsh",
]);

const CONVENTIONAL_TRUNKS = new Set(["main", "master", "trunk"]);

// ANSI CSI, OSC, and 2-byte escapes.
const ANSI_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
// Invisible Unicode format characters (Bidi overrides, zero-width space, BOM)
// while preserving ZWJ (\u200D) and VS16 (\uFE0F) for emoji clusters.
const FORMAT_CHAR_RE = /(?!\u200D|\uFE0F)\p{Cf}/gu;
const CTRL_CHAR_RE = /[\x00-\x1F\x7F]/g;
const LEADING_DECOR_RE =
  /^(?:\[ [!.] \] |[✋⏳●✦○◔◑◕]\uFE0F?(?=\s|$)|[\u2800-\u28FF]+(?=\s|$)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u;

const PROMPT_RE = /^[^\s@]+@[^\s@:]+(?::.*)?$/;
const FALLBACK_IN_RE = /^(\S+)\s+in\s+.+$/i;
const GIT_BASH_RE =
  /^(?:msys|mingw32|mingw64|ucrt64|clang32|clang64|clangarm64|sdk-(?:32|64|msys|ucrt64|clang32|clang64|clangarm64)):(?:~|~\/.*|\/.*)$/i;
const URI_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const FLAG_RE = /^-[-\p{L}]/u;
const TRACKER_KEY_RE = /\b[a-z]{2,6}-\d{2,6}\b/i;

const PUNCT_EDGE = "()[]{}<>\"',;:-–—|";
const PATH_CLOSERS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };

// Flags to ssh(1) that consume the following argument.
const SSH_ARG_FLAGS = new Set([
  "B",
  "b",
  "c",
  "D",
  "E",
  "e",
  "F",
  "I",
  "i",
  "J",
  "L",
  "l",
  "m",
  "O",
  "o",
  "p",
  "Q",
  "R",
  "S",
  "W",
  "w",
]);

function stripExe(s) {
  return s.toLowerCase().endsWith(".exe") ? s.slice(0, -4) : s;
}

function trimPunct(word) {
  let start = 0;
  let end = word.length;
  while (start < end && PUNCT_EDGE.includes(word[start])) start++;
  while (end > start && PUNCT_EDGE.includes(word[end - 1])) end--;
  return word.slice(start, end);
}

function isPunctOnly(word) {
  return trimPunct(word) === "";
}

function isDrivePath(word) {
  return word.length >= 3 && /[a-zA-Z]/.test(word[0]) && word[1] === ":" && (word[2] === "\\" || word[2] === "/");
}

function isUncPath(word) {
  if (!word.startsWith("\\\\")) return false;
  const rest = word.slice(2);
  const slash = rest.indexOf("\\");
  return slash > 0 && slash + 1 < rest.length && rest[slash + 1] !== "\\";
}

function isLocation(word) {
  if (!word) return false;
  return (
    word === "~" ||
    word.startsWith("~/") ||
    word.startsWith("~\\") ||
    word.startsWith("/") ||
    isDrivePath(word) ||
    isUncPath(word) ||
    URI_RE.test(word)
  );
}

export function sanitize(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw;
  if (s.includes("\x1b")) s = s.replace(ANSI_RE, "");
  s = s.replace(FORMAT_CHAR_RE, "");
  s = s.replace(/\s/g, " ");
  s = s.replace(CTRL_CHAR_RE, "");
  s = s.replace(/ {2,}/g, " ").trim();
  s = s.replace(LEADING_DECOR_RE, "").trim();
  return s;
}

export function stripLocations(value) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const kept = [];
  for (let i = 0; i < words.length; i++) {
    const core = trimPunct(words[i]);
    if (!isLocation(core)) {
      kept.push(words[i]);
      continue;
    }
    const opener = words[i][0];
    const closer = PATH_CLOSERS[opener];
    if (closer) {
      if (words[i].slice(1).includes(closer)) continue;
      let closed = -1;
      for (let j = i + 1; j < words.length; j++) {
        if (words[j].includes(closer)) {
          closed = j;
          break;
        }
        if (isPunctOnly(words[j])) break;
      }
      if (closed >= 0) {
        i = closed;
        continue;
      }
    }
    // Escaped spaces inside Unix paths (`foo\ bar/baz`).
    while (i + 1 < words.length && words[i].endsWith("\\")) i++;
  }

  // Drop orphan punctuation left behind around removed locations.
  const tidy = [];
  for (const w of kept) {
    if (!isPunctOnly(w)) {
      tidy.push(w);
      continue;
    }
    if (tidy.length === 0 || isPunctOnly(tidy[tidy.length - 1])) continue;
    tidy.push(w);
  }
  while (tidy.length > 0 && isPunctOnly(tidy[tidy.length - 1])) tidy.pop();
  return tidy.join(" ");
}

export function pathBasename(p) {
  if (!p || typeof p !== "string") return "";
  let s = p.trim();
  if (!s || s === "~" || s === "/" || s === "\\") return "";
  s = s.replace(/[\\/]+$/, "");
  if (!s || /^[a-zA-Z]:$/.test(s)) return "";
  const idx = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  return idx >= 0 ? s.slice(idx + 1) : s;
}

function isHomePath(p) {
  if (!p || typeof p !== "string") return false;
  const s = p.trim().replace(/[\\/]+$/, "");
  if (!s || s === "~") return true;
  if (/^\/Users\/[^/]+$/.test(s) || /^\/home\/[^/]+$/.test(s) || s === "/root") return true;
  if (/^[a-zA-Z]:[\\/]Users[\\/][^\\/]+$/i.test(s)) return true;
  return false;
}

function normalizeAgentKey(lead, term) {
  const candidates = [term?.report?.app, lead?.app, lead?.program?.key, term?.program?.key];
  for (const raw of candidates) {
    if (!raw) continue;
    const k = String(raw).toLowerCase();
    if (k === "claude-code" || k === "claude") return "claude";
    if (k === "codex") return "codex";
    if (k === "opencode") return "opencode";
    if (k === "grok-build" || k === "grok") return "grok";
    if (k === "pi") return "pi";
    if (k === "omp" || k === "oh-my-pi") return "omp";
    if (k === "dsh-tui" || k === "dsh") return "dsh-tui";
    if (k === "antigravity" || k === "agy") return "agy";
    return k;
  }
  return "";
}

function trimSuffixFold(str, suffix) {
  if (!suffix || str.length < suffix.length) return str;
  if (str.slice(str.length - suffix.length).toLowerCase() === suffix.toLowerCase()) {
    return str.slice(0, str.length - suffix.length);
  }
  return str;
}

// Per-agent OSC title unframing (Codex, OpenCode, Grok, Pi, omp, DeepSeek Harness).
export function unframeAgentTitle(raw, agentKey, cwdBase) {
  const s = (raw ?? "").replace(ANSI_RE, "").replace(FORMAT_CHAR_RE, "").trim();
  if (!s) return { text: "", framed: false, declined: true };

  switch (agentKey) {
    case "codex": {
      let rest = s.replace(/^[●\u2800-\u28FF\s]+/u, "");
      for (const prefix of ["[ ! ] Action Required", "[ . ] Action Required"]) {
        if (rest.startsWith(prefix)) {
          rest = rest.slice(prefix.length);
          if (rest.startsWith(" | ")) rest = rest.slice(3);
          break;
        }
      }
      const cut = rest.lastIndexOf(" | ");
      if (cut < 0) return { text: "", framed: true, declined: true };
      const topic = rest.slice(0, cut).trim();
      return topic ? { text: topic, framed: true, declined: false } : { text: "", framed: true, declined: true };
    }
    case "opencode": {
      if (s === "OC |" || s.toLowerCase() === "opencode") {
        return { text: "", framed: true, declined: true };
      }
      if (s.startsWith("OC | ")) {
        const topic = s.slice(5).trim();
        return topic ? { text: topic, framed: true, declined: false } : { text: "", framed: true, declined: true };
      }
      return { text: s, framed: false, declined: false };
    }
    case "grok": {
      const suffix = " - grok";
      if (!s.toLowerCase().endsWith(suffix)) {
        return { text: s, framed: false, declined: false };
      }
      let rest = s.slice(0, s.length - suffix.length).replace(/^[\u2800-\u28FF\s]+/u, "");
      if (rest.startsWith("- ")) {
        const sep = rest.indexOf(" - ", 2);
        if (sep < 0) return { text: "", framed: true, declined: true };
        rest = rest.slice(sep + 3).trim();
      }
      return rest ? { text: rest, framed: true, declined: false } : { text: "", framed: true, declined: true };
    }
    case "pi": {
      if (!s.startsWith("π - ")) return { text: s, framed: false, declined: false };
      let rest = s.slice(4).trim();
      if (!rest) return { text: "", framed: true, declined: true };
      if (cwdBase && rest.toLowerCase() === cwdBase.toLowerCase()) {
        return { text: "", framed: true, declined: true };
      }
      if (cwdBase) rest = trimSuffixFold(rest, ` - ${cwdBase}`).trim();
      return rest ? { text: rest, framed: true, declined: false } : { text: "", framed: true, declined: true };
    }
    case "omp": {
      let rest = null;
      if (s.startsWith("π: ")) {
        rest = s.slice(3).trim();
      } else if (s.startsWith("π ")) {
        const after = s.slice(2);
        const sp = after.indexOf(" ");
        if (sp > 0) {
          const mark = after.slice(0, sp);
          if ([...mark].length <= 2) rest = after.slice(sp + 1).trim();
        }
      }
      if (rest === null) return { text: s, framed: false, declined: false };
      if (!rest || (cwdBase && rest.toLowerCase() === cwdBase.toLowerCase())) {
        return { text: "", framed: true, declined: true };
      }
      return { text: rest, framed: true, declined: false };
    }
    case "dsh-tui": {
      let frame = s.replace(/^(?:✦|[\u2800-\u28FF])\s+/u, "").trim();
      if (frame === "🐋") return { text: "", framed: true, declined: true };
      if (frame.startsWith("🐋 ")) {
        const topic = frame.slice(2).trim();
        return topic ? { text: topic, framed: true, declined: false } : { text: "", framed: true, declined: true };
      }
      return { text: s, framed: false, declined: false };
    }
    default:
      return { text: s, framed: false, declined: false };
  }
}

export function isGenericName(value) {
  if (!value) return true;
  const low = stripExe(value.trim().toLowerCase());
  return GENERIC_TITLES.has(low);
}

export function echoesAgentCommand(cleaned, lead, term, agentKey) {
  if (!cleaned) return false;
  const sp = cleaned.indexOf(" ");
  const cmd = stripExe((sp >= 0 ? cleaned.slice(0, sp) : cleaned).toLowerCase());
  const args = sp >= 0 ? cleaned.slice(sp + 1).trim() : "";

  const agentTokens = new Set(
    [agentKey, lead?.program?.key?.toLowerCase(), term?.foreground?.name?.toLowerCase()].filter(Boolean),
  );
  if (agentKey === "claude") agentTokens.add("claude");
  if (agentKey === "agy") {
    agentTokens.add("agy");
    agentTokens.add("antigravity");
  }
  if (agentKey === "grok") agentTokens.add("grok");

  if (!agentTokens.has(cmd) && !GENERIC_TITLES.has(cmd)) return false;
  return args === "" || FLAG_RE.test(args);
}

export function cleanMeaningful(raw) {
  const trimmed = sanitize(raw);
  if (!trimmed) return "";
  if (GIT_BASH_RE.test(trimmed)) return "";
  const inMatch = trimmed.match(FALLBACK_IN_RE);
  if (inMatch && isGenericName(inMatch[1])) return "";
  if (PROMPT_RE.test(trimmed)) return "";

  const cleaned = stripLocations(trimmed);
  if (!cleaned) return "";
  if (PROMPT_RE.test(cleaned)) return "";
  if (isGenericName(cleaned)) return "";
  return cleaned;
}

export function isTelling(raw, cleaned, lead, term) {
  if (!cleaned) return false;
  const addr = lead?.terminal ?? lead?.address;
  const prog = lead?.program?.name;
  const key = lead?.program?.key;
  const fg = term?.foreground?.name;
  const low = stripExe(cleaned.toLowerCase());
  return (
    cleaned !== addr &&
    low !== (prog ? stripExe(prog.toLowerCase()) : "") &&
    low !== (key ? stripExe(key.toLowerCase()) : "") &&
    low !== (fg ? stripExe(fg.toLowerCase()) : "") &&
    !PROMPT_RE.test(cleaned) &&
    !GENERIC_TITLES.has(low)
  );
}

export function loadReportTitles() {
  try {
    const parsed = JSON.parse(localStorage.getItem(REPORT_TITLES_KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {}
  return {};
}

// Track live agent OSC 7501 report.msg titles (e.g. Antigravity sends its
// conversation title in report.msg while working, and leaves OSC title as "agy").
export function syncReportTitles(allTerminals, cache, persist) {
  const byAddr = new Map();
  let dirty = false;
  for (const term of allTerminals) {
    const addr = term?.address;
    if (!addr) continue;
    byAddr.set(addr, term);
    if (!term.program?.agent) {
      if (addr in cache) {
        delete cache[addr];
        dirty = true;
      }
      continue;
    }
    const app = term.report?.app ?? term.program?.key ?? null;
    const pid = term.foreground?.pid ?? null;
    let prev = cache[addr];
    if (prev && ((pid !== null && prev.pid !== null && prev.pid !== pid) || (app && prev.app && prev.app !== app))) {
      delete cache[addr];
      prev = undefined;
      dirty = true;
    }
    const rawMsg = term.report?.msg;
    const msg = cleanMeaningful(rawMsg);
    const st = term.report?.state ?? term.status;
    if (msg) {
      if (st === "working") {
        if (!prev || prev.title !== msg || prev.kind !== "topic" || prev.pid !== pid || prev.app !== app) {
          cache[addr] = { pid, app, title: msg, kind: "topic" };
          dirty = true;
        }
      } else if ((st === "done" || st === "idle") && (!prev || prev.kind !== "topic")) {
        if (!prev || prev.title !== msg || prev.pid !== pid || prev.app !== app) {
          cache[addr] = { pid, app, title: msg, kind: "fallback" };
          dirty = true;
        }
      }
    }
  }
  for (const addr of Object.keys(cache)) {
    if (!byAddr.has(addr)) {
      delete cache[addr];
      dirty = true;
    }
  }
  if (dirty && persist) {
    try {
      localStorage.setItem(REPORT_TITLES_KEY, JSON.stringify(cache));
    } catch {}
  }
  return byAddr;
}

export function resolveAgentTitle(lead, term, reportTitles) {
  const addr = lead?.terminal ?? lead?.address;
  const agentKey = normalizeAgentKey(lead, term);
  const cwdBase = pathBasename(lead?.cwd ?? term?.cwd);
  const { text, framed, declined } = unframeAgentTitle(lead?.title, agentKey, cwdBase);

  if (!declined && text) {
    const cleaned = cleanMeaningful(text);
    const echoed = !framed && echoesAgentCommand(cleaned, lead, term, agentKey);
    if (cleaned && !echoed && isTelling(lead?.title, cleaned, lead, term)) {
      return cleaned;
    }
  }
  return addr ? (reportTitles?.[addr]?.title ?? "") : "";
}

// Parse host from ssh argv (`ssh -p 2222 deploy@prod-01 tail -f ...` -> `prod-01`).
export function parseSshHost(argv) {
  if (!Array.isArray(argv) || argv.length < 2) return "";
  for (let i = 1; i < argv.length; i++) {
    const arg = String(argv[i] ?? "");
    if (!arg) continue;
    if (arg === "--") {
      return cleanSshDestination(argv[i + 1] ?? "");
    }
    if (arg.startsWith("-") && arg.length > 1) {
      const flag = arg[1];
      if (arg.length === 2 && SSH_ARG_FLAGS.has(flag)) {
        i++; // skip option value
      }
      continue;
    }
    return cleanSshDestination(arg);
  }
  return "";
}

function cleanSshDestination(raw) {
  let dest = String(raw ?? "").trim();
  if (!dest) return "";
  if (dest.startsWith("ssh://")) dest = dest.slice(6);
  const slash = dest.indexOf("/");
  if (slash >= 0) dest = dest.slice(0, slash);
  const at = dest.lastIndexOf("@");
  if (at >= 0) dest = dest.slice(at + 1);
  const colon = dest.indexOf(":");
  if (colon > 0 && !dest.startsWith("[")) dest = dest.slice(0, colon);
  return dest.trim();
}

function remoteSessionOf(lead, term) {
  const fg = stripExe((term?.foreground?.name ?? "").toLowerCase());
  const key = (lead?.program?.key ?? "").toLowerCase();
  const argv0 = pathBasename(Array.isArray(term?.argv) ? term.argv[0] : "").toLowerCase();

  const isMosh = fg === "mosh-client" || fg === "mosh" || key === "mosh" || argv0 === "mosh";
  const isSsh = !isMosh && (fg === "ssh" || key === "ssh" || argv0 === "ssh");
  if (!isSsh && !isMosh) return null;

  const mark = isMosh ? "mosh" : "ssh";
  let host = isSsh ? parseSshHost(term?.argv) : "";

  const rawTitle = sanitize(lead?.title ?? "");
  let remoteTitle = rawTitle;
  if (isMosh && remoteTitle.startsWith("[mosh]")) {
    remoteTitle = remoteTitle.slice(6).trim();
  }
  // Extract host from `user@host:...` prompt if argv didn't provide one.
  if (!host) {
    const promptMatch = remoteTitle.match(/^[^\s@]+@([^\s@:]+):/);
    if (promptMatch) host = promptMatch[1];
  }
  // Reject local shell command echo while connecting (`ssh root@prod-01`).
  const echoes = new RegExp(`^${mark}(?:\\s|$)`, "i").test(remoteTitle);
  const activity = echoes ? "" : cleanMeaningful(remoteTitle);
  return { mark, host, activity };
}

export function shortenBranch(branch, maxLength = DEFAULT_BRANCH_MAX) {
  const cleaned = sanitize(branch).replace(/^[-_./ ]+|[-_./ ]+$/g, "");
  if (!cleaned || maxLength <= 0) return "";
  if (CONVENTIONAL_TRUNKS.has(cleaned)) return "";
  if (cleaned.length <= maxLength) return cleaned;

  const keyMatch = cleaned.match(TRACKER_KEY_RE);
  if (keyMatch) return keyMatch[0].toUpperCase();

  const slash = cleaned.lastIndexOf("/");
  if (slash >= 0 && slash + 1 < cleaned.length) {
    return cutBranchAtSeparator(cleaned.slice(slash + 1), maxLength);
  }

  const short = cutBranchAtSeparator(cleaned, maxLength);
  const firstSep = cleaned.search(/[-_./ ]/);
  if (firstSep > 0 && short === cleaned.slice(0, firstSep)) {
    const after = cleaned.slice(firstSep).replace(/^[-_./ ]+/, "");
    if (after) return cutBranchAtSeparator(after, maxLength);
  }
  return short;
}

function cutBranchAtSeparator(value, maxLen) {
  if (value.length <= maxLen) return value.replace(/^[-_./ ]+|[-_./ ]+$/g, "");
  let head = value.slice(0, maxLen);
  const next = value[maxLen];
  if (!/[-_./ ]/.test(next)) {
    const lastSep = Math.max(
      head.lastIndexOf("-"),
      head.lastIndexOf("_"),
      head.lastIndexOf("."),
      head.lastIndexOf("/"),
      head.lastIndexOf(" "),
    );
    if (lastSep > 0) head = head.slice(0, lastSep);
  }
  return head.replace(/^[-_./ ]+|[-_./ ]+$/g, "");
}

// Drop redundant trailing/leading program name from editor titles (`auth.ts - Nvim` -> `auth.ts`).
function stripProgramKind(title, kind, progName) {
  let s = title;
  for (const label of [progName, kind].filter(Boolean)) {
    for (const sep of [" - ", " — ", " – ", " | "]) {
      const next = trimSuffixFold(s, sep + label);
      if (next !== s) s = next.trim();
      if (s.toLowerCase().startsWith((label + sep).toLowerCase())) {
        s = s.slice(label.length + sep.length).trim();
      }
    }
  }
  return s;
}

function isShellLead(lead, term) {
  if (lead?.program?.shell) return true;
  const key = stripExe((lead?.program?.key ?? "").toLowerCase());
  const fg = stripExe((term?.foreground?.name ?? "").toLowerCase());
  return SHELL_NAMES.has(key) || (key === "shell" && (!fg || SHELL_NAMES.has(fg)));
}

// Pick the pane that speaks for a tab in the tab bar:
// focused pane -> active (blocked/working) agent -> any agent -> first terminal pane.
export function pickTabLead(allPanes, tabId) {
  let focused = null;
  let activeAgent = null;
  let anyAgent = null;
  let first = null;
  for (const p of allPanes) {
    if (p.tab !== tabId) continue;
    if (!first) first = p;
    if (p.focused && p.terminal) focused = p;
    if (p.program?.agent) {
      if (!anyAgent) anyAgent = p;
      if (!activeAgent && (p.status === "blocked" || p.status === "working")) activeAgent = p;
    }
  }
  return focused ?? activeAgent ?? anyAgent ?? first;
}

export function resolveTabLabel(tab, lead, byAddr, reportTitles) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : (prog ?? "Terminal");
  // Respect explicit user renames; only auto-name unnamed tabs or launcher-named tabs.
  if (tab.named && tab.name !== prog) return base;
  if (!lead) return base;

  const addr = lead.terminal ?? lead.address;
  const term = addr ? byAddr?.get(addr) : null;

  // 1. Coding agents: per-agent unframing + echo/noise filtering + OSC 7501 report.msg fallback.
  if (lead.program?.agent) {
    const live = resolveAgentTitle(lead, term, reportTitles);
    return live || base;
  }

  // 2. Remote sessions (SSH / Mosh): show host instead of local cwd/branch.
  const remote = remoteSessionOf(lead, term);
  if (remote) {
    const parts = [remote.mark];
    if (remote.host) parts.push(remote.host);
    if (remote.activity && remote.activity.toLowerCase() !== remote.host.toLowerCase()) {
      parts.push(remote.activity);
    }
    return parts.join(SEP);
  }

  // 3. Non-agent OSC title (editors like nvim, running commands, TUIs).
  const shell = isShellLead(lead, term);
  const activity = cleanMeaningful(lead.title);
  if (activity && isTelling(lead.title, activity, lead, term)) {
    const kindKey = stripExe((lead.program?.key ?? term?.foreground?.name ?? "").toLowerCase());
    if (!shell && kindKey && kindKey !== "program" && !isGenericName(kindKey)) {
      const stripped = stripProgramKind(activity, kindKey, prog);
      if (stripped && stripped.toLowerCase() !== kindKey) {
        return `${kindKey}${SEP}${stripped}`;
      }
      return kindKey;
    }
    return activity;
  }

  // 4. Plain shell fallback: current folder basename + shortened non-trunk Git branch.
  if (shell) {
    const cwd = lead.cwd ?? term?.cwd ?? "";
    const dirBase = isHomePath(cwd) ? "" : pathBasename(cwd);
    const rawBranch = lead.branch ?? "";
    const branch = rawBranch && rawBranch.toLowerCase() !== dirBase.toLowerCase() ? shortenBranch(rawBranch) : "";
    if (dirBase && branch) return `${dirBase}${SEP}${branch}`;
    if (dirBase) return dirBase;
    if (branch) return branch;
  }

  return base;
}
