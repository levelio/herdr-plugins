// Studio Spaces list: worktrees nested under their checkout, project grouping/filtering
// synced via shared("studio.spaceProject") & shared("studio.projectFilter"), clean row visuals.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import {
  spaces,
  machines,
  panes,
  run,
  openOverlay,
  exec,
  hc,
  shared,
  setShared,
  watchFolder,
  window,
  checking,
  layoutOptions,
} from "herdr";
import {
  SPACE_PROJECT_KEY,
  PROJECT_FILTER_KEY,
  getProjectFilter,
  getProjectRegistry,
  projectBadge,
  rememberProjectSpace,
  resolveProjectForSpace,
  selectProjectFilter,
  tildePath,
  touchProject,
} from "./projects.js";

export function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map(c => c.id));
  return ps.find(p => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

function spaceLocations(sp, ps) {
  const spaceByTab = new Map();
  const cwdBySpace = new Map();
  for (const s of sp) for (const tab of s.tabs ?? []) spaceByTab.set(tab.id, s.id);
  for (const pane of ps) {
    const id = spaceByTab.get(pane.tab);
    if (id && pane.cwd && !cwdBySpace.has(id)) cwdBySpace.set(id, pane.cwd);
  }
  const locations = sp.map(s => {
    const machine = s.machine ?? null;
    const cwd = cwdBySpace.get(s.id) ?? s.folder;
    return { machine, cwd, key: JSON.stringify([machine, cwd]) };
  });
  return { spaceByTab, locations };
}

const RAIL_CELL = 34;
const SIDE_MIN = 48;
const railCell = el => h_flex().flex_none().justify_center().child(el);
const base = path => path.replace(/\/+$/, "").split("/").pop();
const repoName = common => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
const FALLBACK = 60000;
const AT_ONCE = 6;

async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find(d => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map(d => d.value);
}

export const PALETTE = [
  ["ansi6", "Cyan"],
  ["ansi3", "Yellow"],
  ["ansi4", "Blue"],
  ["ansi5", "Magenta"],
  ["ansi2", "Green"],
  ["ansi1", "Red"],
];
export const DEFAULT_COLOR = PALETTE[0][0];
const STRONG = {
  ansi6: "#1b8a7e",
  ansi3: "#c8653a",
  ansi4: "#3f74d9",
  ansi5: "#7461e0",
  ansi2: "#2f8f55",
  ansi1: "#c24f84",
};
const markStyle = () => layoutOptions().space_marks ?? "color";
const lettersOn = () => markStyle() === "letter";

export const markFill = (t, color) => (lettersOn() && STRONG[color ?? DEFAULT_COLOR]) || colorFill(t, color);

const luminance = hex => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const letterMark = (name, fill, size, text) =>
  h_flex()
    .size(size)
    .flex_none()
    .rounded(5)
    .bg(fill)
    .items_center()
    .justify_center()
    .text_size(text)
    .font_bold()
    .text_color(
      /^#[0-9a-f]{6}$/i.test(fill) && !Object.values(STRONG).includes(fill) && luminance(fill) > 0.18
        ? "#1b1b1b"
        : "#ffffff",
    )
    .child(EMOJI.exec(name)?.[0] ?? [...name][0]?.toUpperCase() ?? "?");

const colorFill = (t, color) =>
  typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : (t[color ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR]);

const EMOJI =
  /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

function tone(t, status) {
  return t[status] ?? t.unknown;
}

export async function coreMachines() {
  const result = await hc(["machine", "ls", "--json"]);
  return result.code === 0 ? (JSON.parse(result.stdout).machines ?? []).filter(m => !m.temporary) : null;
}

export class SpaceList {
  constructor(cx, persist) {
    this.persist = persist;
    this.git = {};
    this.checked = {};
    this.unsure = new Set();
    this.pending = new Set();
    this.busy = {};
    this.ready = {};
    this.at = {};
    this.watching = new Map();
    this.shown = new Set(spaces().map(s => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.activeAt = -1;
    this.lastActive = null;
    this.machines = [];
    this.machinesLoaded = false;
    this.spaceProjectMap = {};
    this.lastPublishedProjects = "";
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting))
        this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch {
      this.reconnecting = {};
    }
    try {
      this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]"));
    } catch {
      this.folded = new Set();
    }
    if (checking()) return;
    this.refreshMachines(cx);
    this.checkNew(cx);
    cx.timer.every(15000, cx => {
      if (window()?.visible) this.refreshMachines(cx);
    });
    cx.timer.every(250, cx => {
      if (window()?.visible) this.checkNew(cx);
    });
  }

  save(key, value) {
    if (this.persist) localStorage.setItem(key, JSON.stringify(value));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces(),
      ms = machines();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes(), ms);
    if (due.size) this.refreshGit(due, cx);
    if (sp.some(s => !this.shown.has(s.id)) || this.orderingDue(now, ms)) cx.notify();
  }

  due(now, sp, ps, ms) {
    const { spaceByTab, locations } = spaceLocations(sp, ps);
    const at = Object.fromEntries(sp.map((s, i) => [s.id, locations[i].key]));
    const placeByKey = new Map();
    for (const loc of locations) if (loc.cwd) placeByKey.set(loc.key, loc.machine);
    const keys = new Set(placeByKey.keys());
    for (const k of Object.keys(this.git))
      if (!keys.has(k)) {
        delete this.git[k];
        delete this.checked[k];
        this.unsure.delete(k);
      }
    const repos = new Set(
      Object.values(this.git)
        .filter(Boolean)
        .map(g => g.repo),
    );
    for (const [repo, pending] of this.watching)
      if (!repos.has(JSON.stringify([null, repo]))) {
        this.watching.delete(repo);
        pending.cancel();
      }
    const due = new Set([...keys].filter(k => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const busy = {};
    for (const p of ps) {
      const space = spaceByTab.get(p.tab);
      if (!p.terminal || !space) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[space], keys).forEach(k => due.add(k));
    }
    this.busy = busy;
    const returned = new Set();
    for (const m of ms) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) returned.add(m.name);
      this.ready[m.name] = ready;
    }
    const active = window()?.active;
    for (const [key, machine] of placeByKey) {
      if (returned.has(machine)) due.add(key);
      if (
        active &&
        (this.git[key] || this.unsure.has(key)) &&
        !this.folded.has(machine) &&
        now - (this.checked[key] ?? 0) > FALLBACK
      )
        due.add(key);
    }
    return due;
  }

  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter(k => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try {
        const known = await coreMachines();
        if (known) {
          this.machines = known;
          this.machinesLoaded = true;
          let repaired = false;
          for (const machine of known) {
            if (machine.state !== "connected" || !Object.hasOwn(this.reconnecting, machine.name)) continue;
            if (this.reconnecting[machine.name].busy) continue;
            delete this.reconnecting[machine.name];
            repaired = true;
          }
          if (repaired) this.save("machines.reconnecting", this.reconnecting);
        }
      } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = (this.reconnecting[name] ??= { machine, removed: false });
    state.busy = true;
    state.error = null;
    this.save("machines.reconnecting", this.reconnecting);
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try {
              error = JSON.parse(r.stdout || r.stderr).error?.message;
            } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.save("machines.reconnecting", this.reconnecting);
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        this.save("machines.folded", [...this.folded]);
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.save("machines.reconnecting", this.reconnecting);
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async cx => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(
          Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
            while (next < keys.length) await this.check(keys[next++], cx);
          }),
        );
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      const top = r.stdout.replace(/\n$/, ""),
        repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = {
        name,
        branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)",
        ahead,
        behind,
        repo: JSON.stringify([on, repo]),
        linked: repo !== `${top}/.git`,
      };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async cx => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter(k => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    openOverlay({ mod: "studio-side", kind: "popup", width: 216, height: 260, props: { menu: "space", space: w.id } });
  }

  orderingDue(now, ms) {
    return (
      this.ordering &&
      now - this.ordering.at >= 1000 &&
      this.ordering.machines.every(name => ms.some(m => m.name === name && m.layout === "ready"))
    );
  }

  // Always orders ALL spaces first (so space.move indices remain globally consistent),
  // publishes space -> project mappings, remembers the last active space per project,
  // and marks the active space's project as most recently used.
  ordered(sp, ms) {
    const { locations } = spaceLocations(sp, panes());
    const now = Date.now();
    const projectMap = {};
    const list = sp.map((w, i) => {
      const loc = locations[i];
      const key = loc.key;
      if (!this.shown.has(w.id) && (key in this.git || now - (this.born[w.id] ??= now) > 1500)) this.shown.add(w.id);
      const g = this.git[key] ?? null;
      const proj = resolveProjectForSpace(w, loc.cwd, g);
      projectMap[w.id] = proj;
      return { w, i, g, proj };
    });

    this.spaceProjectMap = projectMap;
    const serialized = JSON.stringify(projectMap);
    if (this.persist && serialized !== this.lastPublishedProjects) {
      this.lastPublishedProjects = serialized;
      setShared(SPACE_PROJECT_KEY, projectMap);
    }
    if (this.persist) {
      const activeItem = list.find(r => r.w.active);
      if (activeItem && locations[activeItem.i].key in this.git && activeItem.proj?.key) {
        rememberProjectSpace(activeItem.proj.key, activeItem.w.id);
        const last = this.lastActive;
        if (!last || last.space !== activeItem.w.id || last.project !== activeItem.proj.key) {
          this.lastActive = { space: activeItem.w.id, project: activeItem.proj.key };
          touchProject(activeItem.proj.key);
        }
      }
    }

    const mains = new Set(list.filter(r => r.g && !r.g.linked).map(r => r.g.repo));
    const nested = r => r.g?.linked && mains.has(r.g.repo);
    const worktrees = new Map();
    for (const r of list) {
      if (!nested(r)) continue;
      if (!worktrees.has(r.g.repo)) worktrees.set(r.g.repo, []);
      worktrees.get(r.g.repo).push({ ...r, tree: true });
    }
    const out = [];
    const placed = new Set();
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: false });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      for (const k of worktrees.get(r.g.repo) ?? []) out.push(k);
    }

    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, ms]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(now, ms)) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  emptyProjectCard(t, project) {
    return v_flex()
      .id("studio-empty-project")
      .mt(6)
      .p(12)
      .gap(8)
      .rounded(10)
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .flex_none()
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(projectBadge(t, project, { size: 22, fontSize: 10, radius: 6 }))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(div().text_size(12.5).font_medium().text_color(t.foreground).truncate().child(project.name))
              .child(
                div()
                  .text_size(11)
                  .text_color(t.dim)
                  .truncate()
                  .child(tildePath(project.path) || "No open spaces yet"),
              ),
          ),
      )
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(
            h_flex()
              .id("studio-empty-new-space")
              .flex_1()
              .h(28)
              .px(10)
              .gap(6)
              .rounded(7)
              .items_center()
              .justify_center()
              .bg(t.selected)
              .text_size(12)
              .font_medium()
              .text_color(t.foreground)
              .cursor_pointer()
              .hover(s => s.bg(t.hover))
              .on_click(() => run("space.new", { folder: project.path, machine: project.machine ?? "" }))
              .child(svg("mods/workspace-chrome/plus.svg").size(13))
              .child("New space"),
          )
          .child(
            h_flex()
              .id("studio-empty-show-all")
              .h(28)
              .px(10)
              .rounded(7)
              .items_center()
              .justify_center()
              .text_size(12)
              .text_color(t.muted)
              .cursor_pointer()
              .hover(s => s.bg(t.hover).text_color(t.foreground))
              .on_click(() => selectProjectFilter(null, { autoSwitch: false }))
              .child("All"),
          ),
      );
  }

  hiddenActiveBanner(t, activeRow) {
    const p = activeRow.proj;
    return h_flex()
      .id("studio-hidden-active")
      .mb(4)
      .h(28)
      .px(8)
      .gap(6)
      .rounded(8)
      .flex_none()
      .items_center()
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .text_size(11)
      .text_color(t.muted)
      .child(div().size(6).rounded_full().flex_none().bg(t.accent))
      .child(div().flex_1().min_w(0).truncate().child(`Active: ${p.name}`))
      .child(
        div()
          .id("studio-jump-active-proj")
          .flex_none()
          .px(6)
          .py(2)
          .rounded(5)
          .text_color(t.accent)
          .cursor_pointer()
          .hover(s => s.bg(t.hover))
          .on_click(() => selectProjectFilter(p.key, { autoSwitch: false }))
          .child("Switch"),
      )
      .child(
        div()
          .id("studio-clear-filter-banner")
          .flex_none()
          .px(5)
          .py(2)
          .rounded(5)
          .text_color(t.dim)
          .cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => selectProjectFilter(null, { autoSwitch: false }))
          .child("All"),
      );
  }

  grouped(t, collapsed, sp, ms, colors) {
    const allRows = this.ordered(sp, ms);
    const filterKey = getProjectFilter();
    const registry = getProjectRegistry();
    const filtered = Boolean(filterKey);
    const rows = filtered ? allRows.filter(r => r.proj?.key === filterKey) : allRows;
    const fromIndex = this.pressed === null ? -1 : sp.findIndex(s => s.id === this.pressed);

    const draw = r => {
      const fill = markFill(t, colors[r.w.id]);
      const meta = registry[r.proj?.key];
      const project = r.proj ? { ...r.proj, color: meta?.color, initials: meta?.initials } : null;
      return collapsed
        ? this.compact(r, t, fill, project, filtered)
        : this.row(r, t, fill, fromIndex, sp, project, filtered);
    };

    const banner = [];
    if (filtered && !collapsed) {
      const activeRow = allRows.find(r => r.w.active);
      if (activeRow && activeRow.proj?.key !== filterKey) {
        banner.push(this.hiddenActiveBanner(t, activeRow));
      }
    }

    if (filtered && rows.length === 0) {
      this.activeAt = -1;
      const meta = registry[filterKey];
      if (!collapsed && meta) return [...banner, this.emptyProjectCard(t, meta)];
      if (collapsed) return [];
      return [
        ...banner,
        v_flex()
          .mt(8)
          .p(12)
          .gap(6)
          .rounded(9)
          .bg(t.raised)
          .items_center()
          .child(div().text_size(12).text_color(t.dim).child("No open spaces in this project"))
          .child(
            div()
              .id("studio-reset-empty")
              .px(8)
              .py(3)
              .rounded(6)
              .text_size(11.5)
              .text_color(t.accent)
              .cursor_pointer()
              .hover(s => s.bg(t.hover))
              .on_click(() => setShared(PROJECT_FILTER_KEY, null))
              .child("Show all projects"),
          ),
      ];
    }

    this.activeAt = -1;
    let before = banner.length;
    const remoteAll = [
      ...new Set([
        ...allRows.map(r => r.w.machine).filter(Boolean),
        ...this.machines.map(m => m.name),
        ...Object.keys(this.reconnecting),
      ]),
    ].sort();
    const remote = filtered ? remoteAll.filter(m => rows.some(r => r.w.machine === m)) : remoteAll;

    const loading = m => {
      const layout = ms.find(k => k.name === m)?.layout;
      return (
        layout === "loading" ||
        (!layout && this.machines.some(k => k.name === m && k.state === "connected")) ||
        sp.some(s => (s.machine ?? null) === m && !this.shown.has(s.id))
      );
    };
    const loadingRow = m =>
      h_flex()
        .id(`machine-loading-${m ?? "local"}`)
        .h(28)
        .flex_none()
        .px(collapsed ? 0 : 8)
        .items_center()
        .when(collapsed, el => el.justify_center())
        .text_size(12)
        .text_color(t.dim)
        .child(collapsed ? "…" : "Loading…");

    if (!remote.length) {
      if (!filtered && loading(null) && !rows.length) return [loadingRow(null)];
      const idx = rows.findIndex(r => r.w.active);
      this.activeAt = idx >= 0 ? before + idx : -1;
      return [...banner, ...rows.map(draw)];
    }

    const machineNames = filtered ? [...new Set(rows.map(r => r.w.machine ?? null))] : [null, ...remote];

    return [
      ...banner,
      ...machineNames.flatMap(m => {
        const mine = rows.filter(r => (r.w.machine ?? null) === m);
        const repair = this.reconnecting[m];
        const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
        const connected = !m || machine?.state === "connected";
        const rebuilt = this.rebuilt(machine) || !!repair;
        const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
        const folded = this.folded.has(m);
        const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`)
          .size(13)
          .flex_none();
        const badge = div()
          .absolute()
          .right(-3)
          .bottom(-2)
          .size(6)
          .rounded(3)
          .border_1()
          .border_color(t.chrome)
          .bg(connected ? t.ansi2 : t.dim);
        const head = h_flex()
          .id(`machine-${m ?? "local"}`)
          .h(26)
          .flex_none()
          .px(collapsed ? 0 : 8)
          .gap(7)
          .items_center()
          .text_size(11)
          .text_color(t.dim)
          .when(collapsed, el =>
            el
              .mt(4)
              .w(RAIL_CELL)
              .justify_center()
              .rounded(6)
              .tooltip(
                login
                  ? `${m} needs a login: run ${login}. Click for Copy.`
                  : m
                    ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}`
                    : "This computer",
              ),
          )
          .cursor_pointer()
          .rounded(7)
          .hover(s => s.bg(t.hover))
          .on_click((_e, cx) => {
            if (collapsed && login) {
              run("app.settings", { section: "machines" });
              return;
            }
            folded ? this.folded.delete(m) : this.folded.add(m);
            this.save("machines.folded", [...this.folded]);
            cx.notify();
          })
          .when(machine?.keeps_running_after_logout === false, el =>
            el.child(
              div()
                .id(`machine-logout-${m}`)
                .flex_none()
                .text_color(t.blocked)
                .tooltip("Agents stop when you disconnect. Click for the fix.")
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  openOverlay({ mod: "machine-add", kind: "dialog", width: 560 });
                })
                .child("⚠"),
            ),
          )
          .when(!collapsed, el => el.child(icon))
          .when(collapsed, el =>
            el.child(
              div()
                .relative()
                .flex_none()
                .child(icon)
                .when(Boolean(m), el => el.child(badge)),
            ),
          )
          .when(!collapsed, el =>
            el
              .child(
                div()
                  .flex_1()
                  .truncate()
                  .child(m ?? "This computer"),
              )
              .when(!connected && !rebuilt && !login, el =>
                el.child(
                  div()
                    .flex_none()
                    .child((machine?.state ?? "asleep").replace(/_/g, " ")),
                ),
              )
              .when(rebuilt, el =>
                el.child(
                  h_flex()
                    .flex_none()
                    .gap(3)
                    .items_center()
                    .child(
                      div()
                        .max_w(140)
                        .truncate()
                        .child(repair?.error || "rebuilt ·"),
                    )
                    .child(
                      div()
                        .id(`machine-connect-${m}`)
                        .text_color(repair?.error ? t.blocked : t.muted)
                        .hover(s => s.text_color(t.foreground))
                        .tooltip(
                          repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.",
                        )
                        .on_click((_e, cx) => {
                          cx.stop_propagation();
                          this.reconnect(machine, cx);
                        })
                        .child(repair?.busy ? "Connecting…" : "Connect"),
                    ),
                ),
              )
              .when(connected, el =>
                el.child(
                  div()
                    .id(`machine-add-${m ?? "local"}`)
                    .flex_none()
                    .px(4)
                    .rounded(4)
                    .hover(s => s.bg(t.hover).text_color(t.foreground))
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      run("space.new", { machine: m ?? "" });
                    })
                    .child("+"),
                ),
              )
              .child(
                div()
                  .size(6)
                  .rounded(3)
                  .flex_none()
                  .bg(connected ? t.ansi2 : t.dim),
              )
              .child(
                svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`)
                  .size(11)
                  .flex_none(),
              ),
          );
        const empty = h_flex()
          .id(`machine-new-${m ?? "local"}`)
          .h(28)
          .flex_none()
          .px(collapsed ? 0 : 8)
          .gap(7)
          .items_center()
          .rounded(7)
          .text_size(12)
          .text_color(t.dim)
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => run("space.new", { machine: m ?? "" }))
          .when(collapsed, el =>
            el
              .w(RAIL_CELL)
              .rounded(6)
              .justify_center()
              .tooltip(`New space on ${m ?? "this computer"}`)
              .child(
                h_flex()
                  .size(18)
                  .rounded(5)
                  .border_1()
                  .border_color(t.dim)
                  .items_center()
                  .justify_center()
                  .child(svg("mods/workspace-chrome/plus.svg").size(10)),
              ),
          )
          .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
        if (!collapsed && rebuilt) {
          before += 1;
          return [head];
        }
        const cell = collapsed ? railCell : el => el;
        const guidance =
          !collapsed && login
            ? [
                v_flex()
                  .px(8)
                  .pb(6)
                  .gap(3)
                  .flex_none()
                  .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
                  .child(
                    h_flex()
                      .gap(5)
                      .items_center()
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .truncate()
                          .tooltip(login)
                          .text_size(11)
                          .text_color(t.muted)
                          .child(login),
                      )
                      .child(
                        div()
                          .id(`machine-login-copy-${m}`)
                          .flex_none()
                          .px(5)
                          .py(2)
                          .rounded(4)
                          .text_size(11)
                          .text_color(t.foreground)
                          .bg(t.raised)
                          .cursor_pointer()
                          .hover(s => s.bg(t.hover))
                          .on_click((_e, cx) => {
                            cx.stop_propagation();
                            cx.write_to_clipboard(login);
                            this.copiedLogin = login;
                            cx.notify();
                          })
                          .child(this.copiedLogin === login ? "Copied" : "Copy"),
                      ),
                  ),
              ]
            : [];
        const items = [
          cell(head),
          ...guidance,
          ...(folded ? [] : mine.length ? mine.map(draw) : [loading(m) ? loadingRow(m) : cell(empty)]),
        ];
        const first = folded ? -1 : mine.findIndex(r => r.w.active);
        if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
        before += items.length;
        return items;
      }),
    ];
  }

  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = a => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" · ");
    if (!where && !(g.ahead > 0) && !(g.behind > 0)) return null;
    return h_flex()
      .flex_none()
      .gap(4)
      .justify_end()
      .items_center()
      .text_size(11)
      .text_color(t.dim)
      .when(Boolean(where), el => el.child(div().min_w(0).max_w(96).truncate().tooltip(where).child(where)))
      .when(g.ahead > 0, el => el.child(div().flex_none().child(`↑${g.ahead}`)))
      .when(g.behind > 0, el => el.child(div().flex_none().child(`↓${g.behind}`)));
  }

  // Flush-left 2-line card used when filtered to a single project.
  filteredRow({ w, i, g, tree }, t, fill, fromIndex, sp) {
    const on = w.active;
    const emoji = EMOJI.exec(w.name)?.[0];
    const displayName = emoji && !tree ? w.name.slice(emoji.length).trimStart() : w.name;
    const branch = g?.branch ?? null;
    const isMain = g && !g.linked;
    const subLabel = branch ? (isMain ? `${branch} · main repo` : branch) : isMain ? "main repo" : null;
    const hasSync = g && (g.ahead > 0 || g.behind > 0);
    const statusDot = w.status === "blocked" || w.status === "done";

    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(10)
      .py(7)
      .mb(2)
      .gap(3)
      .flex_none()
      .justify_center()
      .rounded(9)
      .cursor_pointer()
      .when(on, el => el.bg(t.selected).border_1().border_color(t.border))
      .when(!on, el =>
        el
          .border_1()
          .border_color("#00000000")
          .hover(s => s.bg(t.hover)),
      )
      .when(this.pressed === w.id && this.over !== w.id, el => el.opacity(0.5))
      .when(on, el => el.child(div().absolute().left(2).top(8).bottom(8).w(2.5).rounded_full().bg(t.accent)))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, el =>
        el.child(
          div()
            .absolute()
            .left(6)
            .right(6)
            .h(2)
            .rounded_full()
            .bg(t.accent)
            .when(fromIndex < i, line => line.bottom(0))
            .when(fromIndex > i, line => line.top(0)),
        ),
      )
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        if (this.pressed === null) return;
        const source = sp.find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            h_flex()
              .w(14)
              .flex_none()
              .items_center()
              .justify_center()
              .child(
                tree
                  ? svg("mods/workspace-chrome/branch.svg")
                      .size(13)
                      .text_color(on ? t.accent : t.dim)
                  : emoji
                    ? div().text_size(13).child(emoji)
                    : div().size(9).rounded(3).bg(fill),
              ),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(13)
              .when(on, el => el.font_medium())
              .text_color(on ? t.foreground : t.muted)
              .child(displayName),
          )
          .when(w.status === "working", el =>
            el.child(svg("mods/workspace-chrome/spinner.svg").size(11.5).flex_none().text_color(t.working).spin(900)),
          )
          .when(statusDot, el => el.child(div().size(6.5).rounded_full().flex_none().bg(t[w.status]))),
      )
      .when(Boolean(subLabel || hasSync), el =>
        el.child(
          h_flex()
            .pl(22)
            .gap(6)
            .items_center()
            .text_size(11)
            .text_color(t.dim)
            .when(Boolean(subLabel), row =>
              row.child(div().flex_1().min_w(0).truncate().tooltip(subLabel).child(subLabel)),
            )
            .when(g?.ahead > 0, row => row.child(div().flex_none().text_color(t.muted).child(`↑${g.ahead}`)))
            .when(g?.behind > 0, row => row.child(div().flex_none().text_color(t.muted).child(`↓${g.behind}`))),
        ),
      );
  }

  row(entry, t, fill, fromIndex, sp, _project, filtered) {
    if (filtered) return this.filteredRow(entry, t, fill, fromIndex, sp);
    const { w, i, g, tree } = entry;
    const on = w.active;
    const emoji = EMOJI.exec(w.name)?.[0];
    const letters = lettersOn();
    const statusDot = w.status === "blocked" || w.status === "done";
    const tail = g ? this.gitTail(g, tree, w.name, t) : null;

    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(tree ? 29 : 31)
      .flex_none()
      .justify_center()
      .rounded(8)
      .cursor_pointer()
      .when(on, el => el.bg(t.selected))
      .when(!on, el => el.hover(s => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, el => el.opacity(0.5))
      .when(on, el => el.child(div().absolute().left(2).top(7).bottom(7).w(2.5).rounded_full().bg(t.accent)))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, el =>
        el.child(
          div()
            .absolute()
            .left(4)
            .right(4)
            .h(2)
            .rounded_full()
            .bg(t.accent)
            .when(fromIndex < i, line => line.bottom(0))
            .when(fromIndex > i, line => line.top(0)),
        ),
      )
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        if (this.pressed === null) return;
        const source = sp.find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el =>
            el.pl(20).child(
              svg("mods/workspace-chrome/branch.svg")
                .size(13)
                .flex_none()
                .text_color(on ? t.muted : t.dim),
            ),
          )
          .when(!tree && letters, el => el.child(letterMark(w.name, fill, 18, 10.5)))
          .when(!tree && !letters, el =>
            el.child(
              h_flex()
                .w(15)
                .flex_none()
                .items_center()
                .justify_center()
                .child(emoji ? div().text_size(13).child(emoji) : div().size(9).rounded(3).bg(fill)),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_w(SIDE_MIN)
              .truncate()
              .when(on, el => el.font_medium())
              .text_color(on ? t.foreground : t.muted)
              .child(emoji && !tree ? w.name.slice(emoji.length).trimStart() : w.name),
          )
          .when(Boolean(tail), el => el.child(tail))
          .when(statusDot, el => el.child(div().size(6).rounded_full().flex_none().bg(t[w.status]))),
      );
  }

  compact({ w }, t, fill) {
    const emoji = EMOJI.exec(w.name)?.[0];
    return railCell(
      h_flex()
        .id(`space-${w.id}`)
        .relative()
        .w(RAIL_CELL)
        .h(28)
        .rounded(7)
        .justify_center()
        .items_center()
        .cursor_pointer()
        .when(w.active, el => el.bg(t.selected))
        .when(!w.active, el => el.hover(s => s.bg(t.hover)))
        .on_click(() => run("space.select", { id: w.id }))
        .on_mouse_down("right", () => this.menu(w))
        .tooltip(w.name)
        .child(
          lettersOn()
            ? letterMark(w.name, fill, 18, 10.5)
            : emoji
              ? div().text_size(14).child(emoji)
              : div()
                  .size(12)
                  .rounded(4)
                  .bg(fill)
                  .opacity(w.active ? 1 : 0.75),
        )
        .child(div().absolute().right(2).text_size(10).text_color(tone(t, w.status)).child(glyph(w.status))),
    );
  }

  rows(t, collapsed, sp) {
    const ms = machines();
    const colors = { ...(shared("space.colors") ?? {}) };
    let changed = false;
    if (
      sp.length &&
      this.machinesLoaded &&
      ms.length &&
      ms.every(m => m.layout === "ready") &&
      this.machines.every(m => m.state === "connected" && ms.some(slot => slot.name === m.name))
    ) {
      const ids = new Set(sp.map(p => p.id));
      for (const id of Object.keys(colors)) {
        if (ids.has(id)) continue;
        delete colors[id];
        changed = true;
      }
    }
    const counts = new Map(PALETTE.map(([token]) => [token, 0]));
    for (const color of Object.values(colors)) if (counts.has(color)) counts.set(color, counts.get(color) + 1);
    for (const p of sp) {
      if (colors[p.id] || p.name === "~") continue;
      let color = DEFAULT_COLOR;
      for (const [token, count] of counts) if (count < counts.get(color)) color = token;
      colors[p.id] = color;
      counts.set(color, counts.get(color) + 1);
      changed = true;
    }
    if (changed) setShared("space.colors", colors);
    return this.grouped(t, collapsed, sp, ms, colors);
  }
}
