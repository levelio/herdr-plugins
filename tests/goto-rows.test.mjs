import test from "node:test";
import assert from "node:assert/strict";

import { buildGoToRows, goToHeight, pickableRows, ROW_HEIGHT } from "../plugins/studio/mods/studio-tabs/goToRows.js";

const tab = (id, extra = {}) => ({
  id,
  index: Number(id.slice(1)),
  name: id.replace("t", ""),
  active: false,
  status: null,
  ...extra,
});
const space = (id, tabs, extra = {}) => ({ id, name: id, status: null, tabs, ...extra });
const agent = (a, tabId, name = "Claude Code") => ({ address: a, tab: tabId, program: { name } });
const outline = rows =>
  rows.map(r =>
    r.kind === "head"
      ? `#${r.w.id}`
      : r.kind === "ctx"
        ? `  ${r.label}${r.twin ? ` (${r.ctx.index})` : ""}`
        : r.kind === "earlier"
          ? `earlier(${r.count})`
          : r.kind === "space"
            ? `space:${r.machine ?? "here"}`
            : r.kind,
  );

test("spaces with something going on come first, blocked before the rest, quiet ones fold", () => {
  const spaces = [
    space("s1", [tab("t1")]),
    space("s2", [tab("t2")], { status: "working" }),
    space("s3", [tab("t3")], { status: "blocked" }),
  ];
  const rows = buildGoToRows({ spaces, agents: [], terminals: [] });
  assert.deepEqual(outline(rows), ["#s3", "  3", "#s2", "  2", "earlier(1)", "new", "space:here"]);
  assert.deepEqual(outline(buildGoToRows({ spaces, agents: [], terminals: [], showEarlier: true })), [
    "#s3",
    "  3",
    "#s2",
    "  2",
    "earlier(1)",
    "#s1",
    "  1",
    "new",
    "space:here",
  ]);
});

test("tab rows carry the tab bar's title instead of Herdr's position number", () => {
  const spaces = [space("s1", [tab("t1"), tab("t2", { active: true })], { status: "working" })];
  const rows = buildGoToRows({
    spaces,
    agents: [],
    terminals: [],
    titles: { t1: "Implement OAuth", t2: "spark-web-ui › main" },
  });
  assert.deepEqual(
    rows.filter(r => r.kind === "ctx").map(r => r.label),
    ["Implement OAuth", "spark-web-ui › main"],
  );
  // A tab without a computed title falls back to its own name.
  assert.deepEqual(
    buildGoToRows({ spaces, agents: [], terminals: [], titles: { t2: "spark-web-ui › main" } })
      .filter(r => r.kind === "ctx")
      .map(r => r.label),
    ["1", "spark-web-ui › main"],
  );
});

test("tabs sharing a title are marked and show their position", () => {
  const spaces = [space("s1", [tab("t1"), tab("t2"), tab("t3")], { status: "working" })];
  const rows = buildGoToRows({
    spaces,
    agents: [],
    terminals: [],
    titles: { t1: "shell", t2: "shell", t3: "fix login" },
  });
  assert.deepEqual(
    rows.filter(r => r.kind === "ctx").map(r => `${r.label}${r.twin ? ` (${r.ctx.index})` : ""}`),
    ["shell (1)", "shell (2)", "fix login"],
  );
});

test("typing filters by title, space name, tab name and agent, and unfolds quiet spaces", () => {
  const spaces = [
    space("web", [tab("t1")]),
    space("api", [tab("t2"), tab("t3", { name: "deploy" })], { status: "working" }),
  ];
  const agents = [agent("a1", "t1", "Codex"), agent("a2", "t2", "Claude Code")];
  const find = q =>
    buildGoToRows({ spaces, agents, terminals: [], titles: { t1: "Implement OAuth", t2: "fix login" }, filter: q });
  // Quiet spaces unfold under a filter; the fold row stays as the divider.
  assert.deepEqual(outline(find("oauth")), ["earlier(1)", "#web", "  Implement OAuth", "new", "space:here"]);
  assert.deepEqual(outline(find("api")), ["#api", "  fix login", "  deploy", "new", "space:here"]);
  assert.deepEqual(outline(find("codex")), ["earlier(1)", "#web", "  Implement OAuth", "new", "space:here"]);
  assert.deepEqual(outline(find("deploy")), ["#api", "  deploy", "new", "space:here"]);
  assert.deepEqual(outline(find("zzz")), ["empty", "new", "space:here"]);
});

test("each tab row lists its agents and how many helpers run under them", () => {
  const spaces = [space("s1", [tab("t1")], { status: "working" })];
  const agents = [agent("a1", "t1", "Claude Code"), agent("a2", "t1", "Codex")];
  const terminals = [
    { address: "k1", parent: "a1", state: "live" },
    { address: "k2", parent: "k1", state: "live" },
    { address: "k3", parent: "a1", state: "done" },
  ];
  const [row] = buildGoToRows({ spaces, agents, terminals }).filter(r => r.kind === "ctx");
  assert.deepEqual(row.who, ["Claude Code", "Codex"]);
  assert.equal(row.team, 2);
});

test("new-work rows close the list, one per connected machine", () => {
  const rows = buildGoToRows({ spaces: [], agents: [], terminals: [], machines: ["vps", "box"] });
  assert.deepEqual(outline(rows), ["new", "space:here", "space:vps", "space:box"]);
});

test("only tabs, the fold and the new-work rows can be selected", () => {
  const spaces = [space("s1", [tab("t1")], { status: "working" }), space("s2", [tab("t2")])];
  const rows = buildGoToRows({ spaces, agents: [], terminals: [] });
  assert.deepEqual(
    pickableRows(rows).map(r => r.kind),
    ["ctx", "earlier", "new", "space"],
  );
  // The quiet space stays folded, so it adds the fold row instead of a heading and a tab.
  assert.equal(
    goToHeight(rows),
    ROW_HEIGHT.head + ROW_HEIGHT.ctx + ROW_HEIGHT.earlier + ROW_HEIGHT.new + ROW_HEIGHT.space,
  );
  assert.equal(
    goToHeight(buildGoToRows({ spaces: [], agents: [], terminals: [], filter: "zzz" })),
    ROW_HEIGHT.empty + ROW_HEIGHT.new + ROW_HEIGHT.space,
  );
});
