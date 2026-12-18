import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, hc, run, shared, setAgentOrder, window, layoutOptions } from "herdr";
import { getProjectFilter, getSpaceProjectMap, jumpToCrossProjectAgent } from "./projects.js";

const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
const urgency = status => rank[status] ?? 0;
const sections = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";
export const agentsScope = () => layoutOptions().agents_scope ?? "smart";

const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();
const REPORT_TITLES_KEY = "agent.reportTitles";
const GENERIC_AGENT_TITLES = new Set([
  "agy", "pi", "claude", "codex", "opencode", "omp", "gemini", "grok",
  "hermes", "crush", "goose", "kimi", "kiro", "agent",
]);

function isPathLike(raw) {
  return /^[~/]|^[A-Za-z]:\\/.test((raw ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
}

function isTelling(raw, cleaned, lead, term) {
  if (!cleaned) return false;
  const addr = lead?.terminal ?? lead?.address;
  const prog = lead?.program?.name;
  const key = lead?.program?.key;
  const fg = term?.foreground?.name;
  const low = cleaned.toLowerCase();
  return (
    cleaned !== addr &&
    cleaned !== prog &&
    !isPathLike(raw) &&
    !cleaned.includes("@") &&
    low !== key?.toLowerCase() &&
    low !== fg?.toLowerCase() &&
    !GENERIC_AGENT_TITLES.has(low)
  );
}

function loadReportTitles() {
  try {
    const parsed = JSON.parse(localStorage.getItem(REPORT_TITLES_KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {}
  return {};
}

function syncReportTitles(allTerminals, cache, persist) {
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
    const msg = clean(rawMsg);
    const msgTelling = Boolean(msg && !isPathLike(rawMsg) && !GENERIC_AGENT_TITLES.has(msg.toLowerCase()));
    const st = term.report?.state ?? term.status;
    if (msgTelling) {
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
    try { localStorage.setItem(REPORT_TITLES_KEY, JSON.stringify(cache)); } catch {}
  }
  return byAddr;
}

function labelsFor(list, byAddr, reportTitles) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const addr = lead?.terminal ?? lead?.address;
    const term = addr ? byAddr?.get(addr) : null;
    const osc = clean(lead?.title);
    const live = isTelling(lead?.title, osc, lead, term) ? osc : (addr ? reportTitles?.[addr]?.title ?? "" : "");
    const label = tab ? ((tab.name === program || !tab.named || many) && live ? live : tab.name) : live || a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, detail, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function mark(t, status, compact = false) {
  if (status === "blocked") return h_flex().h(19).px(compact ? 5 : 7).flex_none().items_center().justify_center().rounded(6)
    .bg(t.blocked + "24").border_1().border_color(t.blocked + "44")
    .text_color(t.blocked).text_size(10).font_semibold().child(compact ? "!" : "Needs you");
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(12.5).text_color(t.working).spin(900));
  const dot = div().size(7).rounded_full();
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return status === "done" ? slot.child(dot.bg(t.done)) : slot;
}

function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

function spaceDotColor(t, spaceId) {
  const token = shared("space.colors")?.[spaceId];
  if (typeof token === "string" && /^#[0-9a-f]{6}$/i.test(token)) return token;
  return t[token ?? "ansi6"] ?? t.ansi6;
}

export function partitionAgentsByProject(allAgents = agents()) {
  const scope = agentsScope();
  const filterKey = scope === "all" ? null : getProjectFilter();
  if (!filterKey) {
    return { visible: allAgents, otherBlocked: [], filtered: false, scope, filterKey: null };
  }
  const map = getSpaceProjectMap();
  const visible = [];
  const otherBlocked = [];
  for (const a of allAgents) {
    const proj = map[a.space];
    const inActive = proj?.key === filterKey;
    if (scope === "project") {
      if (inActive) visible.push(a);
      else if (a.status === "blocked") otherBlocked.push({ agent: a, project: proj ?? null });
    } else {
      // Smart mode: active/unread/pinned agents stay visible across all projects; Idle stays scoped.
      if (inActive || a.pinned || a.status !== "idle") visible.push(a);
    }
  }
  return { visible, otherBlocked, filtered: true, scope, filterKey };
}

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    this.reportTitles = loadReportTitles();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });
  }

  restorePins(all) {
    const stored = localStorage.getItem("agents.pendingPins");
    if (!stored) return;
    let pins;
    try { pins = JSON.parse(stored); } catch { return; }
    if (!Array.isArray(pins) || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
  }

  togglePin(agent, cx) {
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    cx.notify();
    cx.timer.after(4000, cx => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      cx.notify();
    });

    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async cx => {
      try {
        for (let next = this.pendingPins.get(address); next; next = this.pendingPins.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (this.pendingPins.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else this.pendingPins.delete(address);
          cx.notify();
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) { for (const a of stale) delete choices[a]; saveHelperChoices(choices); }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }

  row(t, a, { label, detail }, members, now, byPriority, folded, forced, projectInfo, isOtherProject) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const duration = age(now - this.changed[a.address].at);
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const pic = appIcon(a.program, 14, t);
    const full = byPriority || a.pinned;
    const title = full ? a.space_name || label : detail ?? (/^\d+$/.test(label) ? a.program?.name || label : label);
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    const dotColor = spaceDotColor(t, a.space);

    const topLine = h_flex().w_full().gap(8).items_center()
      .when(Boolean(pic), el => el.child(
        h_flex().id(`agent-icon-${a.address}`).size(20).flex_none().items_center().justify_center().rounded(5).bg(t.raised)
          .child(pic)
          .when(members.length > 0 && !forced, icon => icon.on_click(toggle)),
      ))
      .child(h_flex().flex_1().min_w(0).items_center().gap(5)
        .child(div().min_w(0).max_w(full && detail ? 114 : 200).truncate().when(a.focused, el => el.font_medium()).text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(title))
        .when(full && Boolean(detail), el => el.child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(`· ${detail}`))))
      .when(Boolean(machine) && !isOtherProject, el => el.child(div().px(4).rounded(4).bg(t.raised).text_size(10).text_color(t.dim).child(machine)))
      .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
        .text_size(11).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
        .when(!forced, btn => btn.h(18).px(4).rounded(5).cursor_pointer()
          .hover(s => s.bg(t.raised).text_color(t.foreground))
          .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .when(folded, btn => btn.child(String(members.length)))))
      .when(this.hovered === a.address, el => el.child(
        div().id(`pin-${a.address}`).p(3).rounded(5).flex_none().text_color(a.pinned ? t.accent : t.dim).cursor_pointer()
          .hover(s => s.bg(t.raised).text_color(t.foreground))
          .tooltip(a.pinned ? "Unpin" : "Pin to the top")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.togglePin(a, cx);
          })
          .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13))))
      .when(this.hovered !== a.address, el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration)))
      .child(mark(t, a.status, byPriority && !a.pinned));

    return v_flex()
      .relative()
      .id(`agent-${a.address}`)
      .px(8)
      .when(isOtherProject, el => el.py(6).gap(3))
      .when(!isOtherProject, el => el.h(34).justify_center())
      .rounded(8)
      .flex_none()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(a.focused ? t.selected : t.hover))
      .cursor_pointer()
      .tooltip([projectInfo?.name, a.space_name, detail, machine].filter(Boolean).join(" · "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => {
        if (isOtherProject) jumpToCrossProjectAgent(a, projectInfo);
        else run("pane.focus", { pane: a.pane });
      })
      .when(a.focused, el => el.child(
        div().absolute().left(2).top(8).bottom(8).w(2.5).rounded_full().bg(t.accent),
      ))
      .child(topLine)
      .when(isOtherProject && Boolean(projectInfo?.name), el => el.child(
        h_flex()
          .pl(pic ? 28 : 0)
          .gap(6)
          .items_center()
          .text_size(11)
          .text_color(t.dim)
          .child(div().size(7).rounded(2).flex_none().bg(dotColor))
          .child(div().flex_1().min_w(0).truncate().child(projectInfo.name))
          .when(Boolean(machine), row => row.child(div().flex_none().px(4).rounded(4).bg(t.raised).text_size(10).child(machine))),
      ));
  }

  subRow(t, parent, { terminal: k, status, lines }, shown, listed, byPriority) {
    const pic = appIcon(k.program, 14, t);
    return h_flex().id(`helper-${parent}-${k.address}`).h(28).pl(28).pr(8).rounded(7).flex_none().items_center()
      .when(k.address === shown, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(18).mr(4).flex_none()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(k.address === shown ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(mark(t, status, byPriority));
  }

  rows(t, rail, scopedAgents = null) {
    const all = terminals();
    const byAddr = syncReportTitles(all, this.reportTitles, this.persist);
    if (this.persist) this.restorePins(all);
    const source = scopedAgents ?? partitionAgentsByProject(agents()).visible;
    const list = source.map(agent => {
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    });
    const listed = new Map(list.map(a => [a.address, a.status]));
    const families = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!families.has(k.parent)) families.set(k.parent, []);
      families.get(k.parent).push(k);
    }
    const tree = (parent, lead = []) => {
      const members = families.get(parent) ?? [];
      return members.flatMap((k, i) => {
        const last = i === members.length - 1;
        const status = listed.get(k.address) ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
        return [{ terminal: k, status, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
      });
    };
    const helpers = new Map(list.map(a => [a.address, tree(a.address)]));
    const nested = new Set([...helpers.values()].flatMap(ks => ks.map(k => k.terminal.address)));
    const status = a => [a.status, ...helpers.get(a.address).map(k => k.status === "done" ? "idle" : k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.track(list, now);
    const top = list.filter(a => rail || a.pinned || !nested.has(a.address)).map(a => ({ agent: a, state: status(a) }));
    const byPriority = !groupedBySpace();
    if (byPriority) top.sort((a, b) => urgency(b.state) - urgency(a.state)
      || this.changed[b.agent.address].at - this.changed[a.agent.address].at
      || b.agent.seq - a.agent.seq);
    const pinned = top.filter(item => item.agent.pinned);
    const rest = top.filter(item => !item.agent.pinned);

    const ordered = [...pinned, ...rest];
    setAgentOrder(ordered.map(({ agent }) => agent.address));

    const filterKey = getProjectFilter();
    const spaceProjectMap = getSpaceProjectMap();

    if (rail) return ordered.map(({ agent: a }, i) => {
      const proj = spaceProjectMap[a.space] ?? null;
      const otherProj = Boolean(filterKey && proj?.key && proj.key !== filterKey);
      return h_flex().flex_none().justify_center().child(h_flex().id(`agent-${a.address}`).w(36).h(28).px(1).gap(3)
        .rounded(7).flex_none().items_center().when(a.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
        .tooltip([proj?.name, a.space_name, a.tab_name].filter(Boolean).join(" · "))
        .on_click(() => otherProj ? jumpToCrossProjectAgent(a, proj) : run("pane.focus", { pane: a.pane }))
        .child(h_flex().flex_1().min_w(0).justify_end().child(appIcon(a.program, 15, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
        .child(mark(t, a.status, true)));
    });

    const titles = labelsFor(ordered.map(({ agent }) => agent), byAddr, this.reportTitles);
    const shown = focused()?.agent;
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const proj = spaceProjectMap[agent.space];
      const otherProj = Boolean(filterKey && proj?.key && proj.key !== filterKey);
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({
        id,
        label: byPriority ? sections[section] : agent.space_name,
        subLabel: !byPriority && otherProj ? proj?.name : null,
        members: [item],
        state: byPriority ? section : null,
      });
    }
    return groups.flatMap(({ id, label, subLabel, members, state }) => {
      const idle = state === "idle";
      const open = idle ? this.idleOpen : !this.folded.has(id);
      const topStatus = members.reduce((top, { agent }) => urgency(agent.status) > urgency(top) ? agent.status : top, null);
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(6).flex_none().items_center().text_size(11)
        .text_color(idle ? t.muted : t[state] ?? t.dim)
        .child(div().font_semibold().truncate().child(label))
        .when(Boolean(subLabel), el => el.child(div().text_size(10.5).text_color(t.dim).truncate().child(`· ${subLabel}`)))
        .when(byPriority || !open, el => el.child(
          div().px(5).h(16).flex().items_center().rounded(8).bg(t.raised).text_size(10).text_color(t.dim).child(String(members.length)),
        ))
        .rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => {
          if (idle) {
            this.idleOpen = !open;
            if (this.persist) localStorage.setItem("idle.open", String(this.idleOpen));
          } else if (open) this.folded.add(id);
          else this.folded.delete(id);
          cx.notify();
        })
        .child(div().flex_1())
        .when(!open && !byPriority && topStatus && topStatus !== "idle", el => el.child(mark(t, topStatus, true)))
        .when(!open || idle, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(12).text_color(t.dim)));
      const choices = helperChoices();
      return [header, ...(open ? members.flatMap(({ agent: a }) => {
        const kids = helpers.get(a.address);
        const forced = kids.some(k => k.status === "blocked");
        const folded = (choices[a.address] ?? layoutOptions().helpers === "folded") && !forced;
        const proj = spaceProjectMap[a.space] ?? null;
        const isOtherProject = Boolean(filterKey && proj?.key && proj.key !== filterKey);
        return [this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced, proj, isOtherProject),
          ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, byPriority)))];
      }) : [])];
    });
  }
}
