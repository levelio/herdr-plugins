import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  sanitize,
  stripLocations,
  unframeAgentTitle,
  cleanMeaningful,
  resolveAgentTitle,
  resolveTabLabel,
  parseSshHost,
  shortenBranch,
  pickTabLead,
  syncReportTitles,
} from "../plugins/studio/mods/studio-side/title.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("all four mod copies of title.js are byte-for-byte identical", () => {
  const copies = [
    "plugins/studio/mods/studio-side/title.js",
    "plugins/studio/mods/studio-tabs/title.js",
    "plugins/auto-title/mods/sheet-side-auto/title.js",
    "plugins/auto-title/mods/sheet-tabs-auto/title.js",
  ].map(rel => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"));

  for (let i = 1; i < copies.length; i++) {
    assert.equal(copies[i], copies[0]);
  }
});

test("sanitize strips ANSI, Bidi/format chars, leading spinners, and preserves emoji ZWJ", () => {
  assert.equal(sanitize("\x1b[32m⠋ Implement OAuth\x1b[0m"), "Implement OAuth");
  assert.equal(sanitize("Fix \u202Ereverse\u200Bbug"), "Fix reversebug");
  assert.equal(sanitize("work 👨‍👩‍👧‍👦"), "work 👨‍👩‍👧‍👦");
  assert.equal(sanitize("[ ! ] Fix login"), "Fix login");
  assert.equal(sanitize("[auth] Fix login"), "[auth] Fix login");
});

test("stripLocations removes absolute/home/URI paths while preserving relative paths", () => {
  assert.equal(stripLocations("auth.ts (~/Projects/app/src) - Nvim"), "auth.ts - Nvim");
  assert.equal(stripLocations("auth.ts (C:\\Users\\Jane Doe) - Nvim"), "auth.ts - Nvim");
  assert.equal(stripLocations("[/tmp/work/app] build failed"), "build failed");
  assert.equal(stripLocations("- (oil:///home/dev/app) - Nvim"), "Nvim");
  assert.equal(stripLocations("Fix bug in src/auth.ts"), "Fix bug in src/auth.ts");
  assert.equal(stripLocations("~"), "");
});

test("cleanMeaningful rejects shell prompts, oh-my-posh, Git Bash, and generic titles", () => {
  assert.equal(cleanMeaningful("pwsh in dashboard"), "");
  assert.equal(cleanMeaningful("zsh in ~/Projects/app"), "");
  assert.equal(cleanMeaningful("MINGW64:/c/Users/dev/app"), "");
  assert.equal(cleanMeaningful("alex@macbook:~/work"), "");
  assert.equal(cleanMeaningful("zhiqiang@MacBook: ~/Projects/herdr-plugins"), "");
  assert.equal(cleanMeaningful("Claude Code"), "");
  assert.equal(cleanMeaningful("pwsh.exe"), "");
  assert.equal(cleanMeaningful("Fix email user@example.com"), "Fix email user@example.com");
});

test("per-agent unframing handles Codex, OpenCode, Grok, Pi, omp, and DeepSeek Harness", () => {
  assert.deepEqual(
    unframeAgentTitle("[ ! ] Action Required | Refactor auth | herdr-plugins", "codex", "herdr-plugins"),
    { text: "Refactor auth", framed: true, declined: false },
  );
  assert.deepEqual(unframeAgentTitle("● ⠋ Fix cache | my-repo", "codex", "my-repo"), {
    text: "Fix cache",
    framed: true,
    declined: false,
  });
  assert.equal(unframeAgentTitle("herdr-plugins", "codex", "herdr-plugins").declined, true);

  assert.deepEqual(unframeAgentTitle("OC | Add dark mode", "opencode", "app"), {
    text: "Add dark mode",
    framed: true,
    declined: false,
  });
  assert.equal(unframeAgentTitle("OpenCode", "opencode", "app").declined, true);

  assert.deepEqual(unframeAgentTitle("⠹ - Thinking - Implement OAuth - grok", "grok", "app"), {
    text: "Implement OAuth",
    framed: true,
    declined: false,
  });
  assert.deepEqual(unframeAgentTitle("Implement OAuth - grok", "grok", "app"), {
    text: "Implement OAuth",
    framed: true,
    declined: false,
  });

  assert.equal(unframeAgentTitle("π - herdr-plugins", "pi", "herdr-plugins").declined, true);
  assert.deepEqual(unframeAgentTitle("π - Refactor parser - herdr-plugins", "pi", "herdr-plugins"), {
    text: "Refactor parser",
    framed: true,
    declined: false,
  });

  assert.deepEqual(unframeAgentTitle("π ⠋ Fix sidebar", "omp", "herdr-plugins"), {
    text: "Fix sidebar",
    framed: true,
    declined: false,
  });
  assert.equal(unframeAgentTitle("π > herdr-plugins", "omp", "herdr-plugins").declined, true);

  assert.deepEqual(unframeAgentTitle("✦ 🐋 Build title engine", "dsh-tui", "app"), {
    text: "Build title engine",
    framed: true,
    declined: false,
  });
  assert.equal(unframeAgentTitle("✦ 🐋", "dsh-tui", "app").declined, true);
});

test("resolveAgentTitle rejects echoed CLI commands and falls back to report.msg cache", () => {
  const cache = {};
  const terms = [
    {
      address: "t1",
      cwd: "/Users/dev/herdr-plugins",
      program: { key: "agy", name: "Antigravity", agent: true },
      foreground: { pid: 100, name: "agy" },
      report: { app: "antigravity", state: "working", msg: "Upgrade auto-title engine" },
    },
  ];
  const byAddr = syncReportTitles(terms, cache, false);

  const lead = {
    terminal: "t1",
    cwd: "/Users/dev/herdr-plugins",
    title: "agy --dangerously-skip-permissions",
    program: { key: "agy", name: "Antigravity", agent: true },
  };
  assert.equal(resolveAgentTitle(lead, byAddr.get("t1"), cache), "Upgrade auto-title engine");

  // Non-flag titles starting with agent name stay intact.
  const realTitleLead = { ...lead, title: "agy - tab naming" };
  assert.equal(resolveAgentTitle(realTitleLead, byAddr.get("t1"), cache), "agy - tab naming");
});

test("shortenBranch skips trunks, extracts tracker keys, and trims long branches cleanly", () => {
  assert.equal(shortenBranch("main"), "");
  assert.equal(shortenBranch("master"), "");
  assert.equal(shortenBranch("trunk"), "");
  assert.equal(shortenBranch("feat/oauth"), "feat/oauth");
  assert.equal(shortenBranch("bugfix-asa-cpanel-uapi-mc-13675"), "MC-13675");
  assert.equal(shortenBranch("feat/auto-title-engine-v2"), "auto-title");
  assert.equal(shortenBranch("chore-prettierignore-nested-worktrees"), "prettierigno");
});

test("parseSshHost skips flags with arguments and drops user@", () => {
  assert.equal(
    parseSshHost(["ssh", "-p", "2222", "-i", "~/.ssh/id", "deploy@prod-01", "tail", "-f", "/var/log/syslog"]),
    "prod-01",
  );
  assert.equal(parseSshHost(["ssh", "-A", "devbox"]), "devbox");
});

test("resolveTabLabel handles manual names, editors, SSH, and plain shells", () => {
  const emptyMap = new Map();
  const emptyCache = {};

  // Manual tab name is never overridden.
  assert.equal(
    resolveTabLabel(
      { id: "tb1", name: "My Custom Tab", named: true },
      {
        terminal: "t1",
        title: "Fix auth",
        cwd: "/Users/dev/app",
        program: { key: "claude", name: "Claude Code", agent: true },
      },
      emptyMap,
      emptyCache,
    ),
    "My Custom Tab",
  );

  // Launcher-named tab ("Claude Code") IS auto-named once live title exists.
  assert.equal(
    resolveTabLabel(
      { id: "tb2", name: "Claude Code", named: true },
      {
        terminal: "t2",
        title: "✳ Fix auth race",
        cwd: "/Users/dev/app",
        program: { key: "claude", name: "Claude Code", agent: true },
      },
      emptyMap,
      emptyCache,
    ),
    "Fix auth race",
  );

  // Neovim editor strips path and deduplicates trailing "- Nvim".
  assert.equal(
    resolveTabLabel(
      { id: "tb3", name: "1", named: false },
      {
        terminal: "t3",
        title: "auth.ts (~/Projects/app/src) - Nvim",
        cwd: "/Users/dev/app",
        program: { key: "nvim", name: "Neovim", agent: false, shell: false },
      },
      emptyMap,
      emptyCache,
    ),
    "nvim › auth.ts",
  );

  // SSH remote session shows host instead of local cwd/branch.
  const sshMap = new Map([
    ["t4", { address: "t4", argv: ["ssh", "-p", "2222", "root@prod-01"], foreground: { name: "ssh" } }],
  ]);
  assert.equal(
    resolveTabLabel(
      { id: "tb4", name: "1", named: false },
      {
        terminal: "t4",
        title: "ssh root@prod-01",
        cwd: "/Users/dev/app",
        branch: "feat/x",
        program: { key: "ssh", name: "ssh", agent: false, shell: false },
      },
      sshMap,
      emptyCache,
    ),
    "ssh › prod-01",
  );

  // Plain shell in repo on feature branch shows dir › shortened branch.
  assert.equal(
    resolveTabLabel(
      { id: "tb5", name: "1", named: false },
      {
        terminal: "t5",
        title: "zhiqiang@MacBook: ~/Projects/herdr-plugins",
        cwd: "/Users/zhiqiang/Projects/herdr-plugins",
        branch: "feature/MC-13675-tabs",
        program: { key: "zsh", name: "zsh", agent: false, shell: true },
      },
      emptyMap,
      emptyCache,
    ),
    "herdr-plugins › MC-13675",
  );

  // Worktree directory matching branch name doesn't repeat the branch.
  assert.equal(
    resolveTabLabel(
      { id: "tb6", name: "1", named: false },
      {
        terminal: "t6",
        title: "~",
        cwd: "/Users/zhiqiang/.herdr/worktrees/app/feat-oauth",
        branch: "feat-oauth",
        program: { key: "zsh", name: "zsh", agent: false, shell: true },
      },
      emptyMap,
      emptyCache,
    ),
    "feat-oauth",
  );

  // Shell at $HOME falls back to shell/Terminal name.
  assert.equal(
    resolveTabLabel(
      { id: "tb7", name: "1", named: false },
      {
        terminal: "t7",
        title: "~",
        cwd: "/Users/zhiqiang",
        branch: null,
        program: { key: "zsh", name: "zsh", agent: false, shell: true },
      },
      emptyMap,
      emptyCache,
    ),
    "zsh",
  );
});

test("pickTabLead prefers focused pane, then active agent, then any agent, then first pane", () => {
  const panes = [
    { tab: "tb1", terminal: "t1", focused: false, program: { agent: false } },
    { tab: "tb1", terminal: "t2", focused: false, status: "idle", program: { agent: true } },
    { tab: "tb1", terminal: "t3", focused: false, status: "working", program: { agent: true } },
  ];
  assert.equal(pickTabLead(panes, "tb1").terminal, "t3");

  panes[0].focused = true;
  assert.equal(pickTabLead(panes, "tb1").terminal, "t1");
});
