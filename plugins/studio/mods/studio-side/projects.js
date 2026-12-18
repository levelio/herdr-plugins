import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  agents,
  closeOverlay,
  exec,
  focused,
  home,
  panes,
  pickFolder,
  props,
  run,
  setShared,
  shared,
  spaces,
} from "herdr";
import { sortProjects } from "./projectOrder.js";

export const PROJECT_FILTER_KEY = "studio.projectFilter";
export const PROJECT_REGISTRY_KEY = "studio.projects";
export const SPACE_PROJECT_KEY = "studio.spaceProject";
export const RETURN_TO_KEY = "studio.returnTo";
export const PICKER_STATE_KEY = "studio.picker";
export const LAST_SPACE_KEY = "studio.lastSpaceByProject";
export const LAST_PROJECT_AT_KEY = "studio.lastProjectAt";

const EMOJI =
  /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

export const PROJECT_COLORS = [
  {
    id: "blue",
    name: "Blue",
    hex: "#3b82f6",
    darkBg: "#172b4d",
    darkFg: "#60a5fa",
    lightBg: "#dbeafe",
    lightFg: "#1d4ed8",
  },
  {
    id: "indigo",
    name: "Indigo",
    hex: "#6366f1",
    darkBg: "#23224f",
    darkFg: "#818cf8",
    lightBg: "#e0e7ff",
    lightFg: "#4338ca",
  },
  {
    id: "emerald",
    name: "Emerald",
    hex: "#10b981",
    darkBg: "#12352a",
    darkFg: "#34d399",
    lightBg: "#d1fae5",
    lightFg: "#047857",
  },
  {
    id: "amber",
    name: "Amber",
    hex: "#f59e0b",
    darkBg: "#3b2a12",
    darkFg: "#fbbf24",
    lightBg: "#fef3c7",
    lightFg: "#b45309",
  },
  {
    id: "rose",
    name: "Rose",
    hex: "#f43f5e",
    darkBg: "#3d1825",
    darkFg: "#fb7185",
    lightBg: "#ffe4e6",
    lightFg: "#be123c",
  },
  {
    id: "cyan",
    name: "Cyan",
    hex: "#06b6d4",
    darkBg: "#11333d",
    darkFg: "#22d3ee",
    lightBg: "#cffafe",
    lightFg: "#0e7490",
  },
  {
    id: "violet",
    name: "Violet",
    hex: "#8b5cf6",
    darkBg: "#2c1d4a",
    darkFg: "#a78bfa",
    lightBg: "#ede9fe",
    lightFg: "#6d28d9",
  },
  {
    id: "teal",
    name: "Teal",
    hex: "#14b8a6",
    darkBg: "#113633",
    darkFg: "#2dd4bf",
    lightBg: "#ccfbf1",
    lightFg: "#0f766e",
  },
];

export function normalizePath(path) {
  if (!path) return "";
  const clean = String(path).replace(/\\/g, "/");
  if (clean === "/" || clean === "~") return clean;
  return clean.replace(/\/+$/, "");
}

export function pathBase(path) {
  const clean = normalizePath(path);
  if (!clean || clean === "~" || clean === "/") return clean || "~";
  return clean.split("/").pop() || clean;
}

export function tildePath(path) {
  const clean = normalizePath(path);
  const h = normalizePath(home());
  if (!clean || !h) return clean;
  if (clean === h) return "~";
  return clean.startsWith(h + "/") ? "~" + clean.slice(h.length) : clean;
}

export function repoNameFromCommon(common) {
  const clean = normalizePath(common);
  if (clean.endsWith("/.git")) return pathBase(clean.slice(0, -5));
  const own = pathBase(clean);
  return own === ".bare" ? pathBase(clean.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
}

export function mainPathFromCommon(common, fallback) {
  const clean = normalizePath(common);
  if (clean.endsWith("/.git")) return clean.slice(0, -5);
  const own = pathBase(clean);
  if (own === ".bare") return clean.slice(0, -own.length - 1);
  return normalizePath(fallback || clean);
}

// Two-letter initials: first letter of first segment + first letter of last segment.
// e.g. my-web-ui -> MU, backend-api -> BA.
export function projectInitials(name) {
  const text = (name ?? "").trim();
  if (!text) return "?";
  const emoji = EMOJI.exec(text)?.[0];
  if (emoji) return emoji;
  if (text === "~") return "~";
  const parts = text.split(/[-_\s./]+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = [...parts[0]][0] ?? "";
    const last = [...parts[parts.length - 1]][0] ?? "";
    return (first + last).toUpperCase();
  }
  const chars = [...text];
  return chars.slice(0, 2).join("").toUpperCase();
}

function hashName(str) {
  let h = 2166136261;
  for (const ch of str ?? "") h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

function isLightTheme(t) {
  const hex = t?.background ?? t?.chrome;
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}/i.test(hex)) return false;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

export function projectColorSpec(t, name, colorId) {
  const spec =
    PROJECT_COLORS.find(c => c.id === colorId) ?? PROJECT_COLORS[hashName(name || "project") % PROJECT_COLORS.length];
  const light = isLightTheme(t);
  return {
    id: spec.id,
    hex: spec.hex,
    bg: light ? spec.lightBg : spec.darkBg,
    fg: light ? spec.lightFg : spec.darkFg,
  };
}

export function projectBadge(t, project, opts = {}) {
  const { size = 20, fontSize = 9.5, radius = 5, selected = false, ringBg } = opts;
  const label = project?.initials || projectInitials(project?.name);
  const emoji = EMOJI.exec(label)?.[0];
  const spec = projectColorSpec(t, project?.name, project?.color);
  const box = h_flex()
    .size(size)
    .flex_none()
    .rounded(radius)
    .bg(spec.bg)
    .border_1()
    .border_color(spec.fg + "33")
    .items_center()
    .justify_center()
    .text_size(emoji ? fontSize + 2 : fontSize)
    .font_bold()
    .text_color(spec.fg)
    .child(label);
  if (!selected) return box;
  return div()
    .relative()
    .size(size)
    .flex_none()
    .child(box)
    .child(
      h_flex()
        .absolute()
        .right(-3)
        .bottom(-3)
        .size(12)
        .rounded_full()
        .bg("#3b82f6")
        .border_1()
        .border_color(ringBg ?? t.popover)
        .items_center()
        .justify_center()
        .child(svg("mods/workspace-chrome/check.svg").size(7.5).text_color("#ffffff")),
    );
}

export function getProjectFilter() {
  const value = shared(PROJECT_FILTER_KEY);
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function getProjectRegistry() {
  const raw = shared(PROJECT_REGISTRY_KEY);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export function getSpaceProjectMap() {
  const raw = shared(SPACE_PROJECT_KEY);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export function getLastSpaceByProject() {
  const raw = shared(LAST_SPACE_KEY);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export function rememberProjectSpace(projectKey, spaceId) {
  if (!projectKey || !spaceId) return;
  const prev = getLastSpaceByProject();
  if (prev[projectKey] === spaceId) return;
  setShared(LAST_SPACE_KEY, { ...prev, [projectKey]: spaceId });
}

// project key -> when it was last used; drives the switcher's most-recently-used order.
export function getLastProjectAt() {
  const raw = shared(LAST_PROJECT_AT_KEY);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export function touchProject(projectKey) {
  if (!projectKey) return;
  const prev = getLastProjectAt();
  // Always newer than every recorded stamp, even if the clock went backwards or two
  // switches share a millisecond: only the order matters, never the absolute value.
  const at = Math.max(Date.now(), ...Object.values(prev).map(Number).filter(Number.isFinite)) + 1;
  setShared(LAST_PROJECT_AT_KEY, { ...prev, [projectKey]: at });
}

export function forgetProject(projectKey) {
  const prev = getLastProjectAt();
  if (!projectKey || !Object.hasOwn(prev, projectKey)) return;
  const next = { ...prev };
  delete next[projectKey];
  setShared(LAST_PROJECT_AT_KEY, next);
}

export function getReturnTo() {
  const raw = shared(RETURN_TO_KEY);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
}

export function setReturnTo(value) {
  setShared(RETURN_TO_KEY, value ?? null);
}

export function clearReturnTo() {
  if (getReturnTo()) setShared(RETURN_TO_KEY, null);
}

export function jumpToCrossProjectAgent(agent, targetProject) {
  const currentFilter = getProjectFilter();
  const targetKey = targetProject?.key ?? null;
  if (currentFilter && targetKey && targetKey !== currentFilter) {
    const existing = getReturnTo();
    const cur = focused();
    const allSpaces = spaces();
    const curSpace = allSpaces.find(s => s.id === cur?.space) ?? allSpaces.find(s => s.active);
    const spaceProjectMap = getSpaceProjectMap();
    const curProj = curSpace ? spaceProjectMap[curSpace.id] : null;
    if (curProj?.key && curSpace?.id) rememberProjectSpace(curProj.key, curSpace.id);
    if (targetKey && agent?.space) rememberProjectSpace(targetKey, agent.space);
    // Keep the original home-project anchor across consecutive jumps (A -> B -> C returns to A).
    if (!existing || (curProj?.key === currentFilter && existing.filterKey !== currentFilter)) {
      const registry = getProjectRegistry();
      const projectName =
        curProj?.key === currentFilter
          ? curProj.name
          : (registry[currentFilter]?.name ??
            Object.values(spaceProjectMap).find(p => p?.key === currentFilter)?.name ??
            curSpace?.name ??
            "Previous project");
      setReturnTo({
        pane: cur?.pane ?? null,
        space: curSpace?.id ?? null,
        spaceName: curSpace?.name ?? "",
        filterKey: currentFilter,
        projectName,
      });
    }
    setShared(PROJECT_FILTER_KEY, targetKey);
    touchProject(targetKey);
  }
  run("pane.focus", { pane: agent.pane });
}

export function returnToPrevious() {
  const ret = getReturnTo();
  if (!ret) return;
  setReturnTo(null);
  setShared(PROJECT_FILTER_KEY, ret.filterKey ?? null);
  if (ret.filterKey) touchProject(ret.filterKey);
  const allPanes = panes();
  if (ret.pane && allPanes.some(p => p.pane === ret.pane)) {
    run("pane.focus", { pane: ret.pane });
    return;
  }
  const allSpaces = spaces();
  if (ret.space && allSpaces.some(s => s.id === ret.space)) {
    run("space.select", { id: ret.space });
    return;
  }
  if (ret.filterKey) {
    const map = getSpaceProjectMap();
    const fallback = allSpaces.find(s => map[s.id]?.key === ret.filterKey);
    if (fallback) run("space.select", { id: fallback.id });
  }
}

export function updateProjectRegistry(mutator) {
  const next = { ...getProjectRegistry() };
  mutator(next);
  setShared(PROJECT_REGISTRY_KEY, next);
  return next;
}

export function resolveProjectForSpace(space, cwd, gitInfo) {
  const machine = space.machine ?? null;
  if (gitInfo?.repo) {
    let commonDir = "";
    try {
      commonDir = JSON.parse(gitInfo.repo)?.[1] ?? "";
    } catch {}
    const path = mainPathFromCommon(commonDir, cwd || space.folder);
    return {
      key: gitInfo.repo,
      name: gitInfo.name || pathBase(path) || space.name || "~",
      path,
      machine,
      isGit: true,
    };
  }
  const folder = normalizePath(cwd || space.folder || "~");
  const isHome = !folder || folder === "~" || (!machine && folder === normalizePath(home()));
  const canonical = isHome ? "~" : folder;
  return {
    key: JSON.stringify([machine, canonical]),
    name: isHome ? "~" : pathBase(canonical) || space.name || "~",
    path: isHome ? (machine ? "" : home()) : canonical,
    machine,
    isGit: false,
  };
}

export function buildProjectsList(spaceProjectMap = getSpaceProjectMap(), allSpaces = spaces(), allAgents = agents()) {
  const registry = getProjectRegistry();
  const map = new Map();

  for (const [key, meta] of Object.entries(registry)) {
    if (!meta || typeof meta !== "object") continue;
    map.set(key, {
      key,
      name: meta.name || pathBase(meta.path) || "project",
      path: meta.path || "",
      machine: meta.machine ?? null,
      color: meta.color ?? null,
      initials: meta.initials ?? null,
      pinned: Boolean(meta.pinned),
      added: Boolean(meta.added),
      spaceCount: 0,
      blockedCount: 0,
      workingCount: 0,
      hasActive: false,
      spaceIds: [],
    });
  }

  for (const s of allSpaces) {
    const info = spaceProjectMap[s.id];
    if (!info?.key) continue;
    let entry = map.get(info.key);
    if (!entry) {
      entry = {
        key: info.key,
        name: info.name,
        path: info.path,
        machine: info.machine ?? null,
        color: null,
        initials: null,
        pinned: false,
        added: false,
        spaceCount: 0,
        blockedCount: 0,
        workingCount: 0,
        hasActive: false,
        spaceIds: [],
      };
      map.set(info.key, entry);
    } else {
      if (!entry.path && info.path) entry.path = info.path;
      if (!entry.name && info.name) entry.name = info.name;
    }
    entry.spaceCount += 1;
    entry.spaceIds.push(s.id);
    if (s.active) entry.hasActive = true;
  }

  for (const a of allAgents) {
    const info = spaceProjectMap[a.space];
    if (!info?.key) continue;
    const entry = map.get(info.key);
    if (!entry) continue;
    if (a.status === "blocked") entry.blockedCount += 1;
    else if (a.status === "working") entry.workingCount += 1;
  }

  const list = [...map.values()].filter(p => p.spaceCount > 0 || p.added || p.pinned);
  return sortProjects(list, getLastProjectAt());
}

export function selectProjectFilter(projectKey, { autoSwitch = true, spaceProjectMap = getSpaceProjectMap() } = {}) {
  const next = projectKey || null;
  const allSpaces = spaces();
  const active = allSpaces.find(s => s.active);
  if (active && spaceProjectMap[active.id]?.key) {
    rememberProjectSpace(spaceProjectMap[active.id].key, active.id);
  }
  setShared(PROJECT_FILTER_KEY, next);
  if (next) touchProject(next);
  const ret = getReturnTo();
  if (ret && (next === null || next === ret.filterKey)) setReturnTo(null);
  if (!next || !autoSwitch) return;
  if (active && spaceProjectMap[active.id]?.key === next) return;
  const rememberedId = getLastSpaceByProject()[next];
  const target =
    (rememberedId && allSpaces.find(s => s.id === rememberedId && spaceProjectMap[s.id]?.key === next)) ??
    allSpaces.find(s => spaceProjectMap[s.id]?.key === next);
  if (target) {
    rememberProjectSpace(next, target.id);
    run("space.select", { id: target.id });
  }
}

export class ProjectPicker {
  constructor(options, cx) {
    this.options = options ?? {};
    this.query = "";
    this.at = 0;
    this.busy = false;
    this.hoveredKey = null;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search projects…" });
    this.inputFocused = true;
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      this.at = 0;
      cx.notify();
    });
    this.input.on("focus", (_e, cx) => {
      this.inputFocused = true;
      cx.notify();
    });
    this.input.on("blur", (_e, cx) => {
      this.inputFocused = false;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.activateHighlighted(cx));
    this.handle.focus();
    this.input.focus();
    cx.timer.after(80, () => this.input.focus());
  }

  close(explicit = false) {
    setShared(PICKER_STATE_KEY, { id: null, closedAt: explicit ? 0 : Date.now() });
    if (explicit && typeof this.options.onExplicitClose === "function") this.options.onExplicitClose();
    closeOverlay(props().overlay);
  }

  projects() {
    const spaceProjectMap = this.options.spaceProjectMap ?? getSpaceProjectMap();
    return buildProjectsList(spaceProjectMap, spaces(), agents());
  }

  items() {
    const q = this.query.trim().toLowerCase();
    const list = this.projects().filter(
      p => !q || `${p.name} ${p.path} ${projectInitials(p.name)}`.toLowerCase().includes(q),
    );
    const out = [];
    if (!q) {
      out.push({ kind: "add", id: "__add__" });
      out.push({ kind: "all", id: "__all__" });
    }
    for (const p of list) out.push({ kind: "project", id: p.key, project: p });
    return out;
  }

  activateHighlighted(cx) {
    const rows = this.items();
    const row = rows[Math.max(0, Math.min(this.at, rows.length - 1))];
    if (!row) return;
    if (row.kind === "add") this.addProject(cx);
    else if (row.kind === "all") {
      selectProjectFilter(null, { autoSwitch: false });
      this.close(true);
    } else if (row.kind === "project") {
      selectProjectFilter(row.project.key, {
        autoSwitch: true,
        spaceProjectMap: this.options.spaceProjectMap ?? getSpaceProjectMap(),
      });
      this.close(true);
    }
  }

  addProject(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    cx.spawn(async cx => {
      try {
        const picked = await pickFolder({ prompt: "Add project" });
        if (!picked) {
          this.busy = false;
          this.input.focus();
          cx.notify();
          return;
        }
        const folder = normalizePath(picked);
        let key = JSON.stringify([null, folder]);
        let name = pathBase(folder);
        let mainPath = folder;
        try {
          const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder });
          if (r.code === 0 && r.stdout.trim()) {
            const common = normalizePath(r.stdout.trim());
            key = JSON.stringify([null, common]);
            name = repoNameFromCommon(common);
            mainPath = mainPathFromCommon(common, folder);
          }
        } catch {}
        updateProjectRegistry(reg => {
          const prev = reg[key] ?? {};
          reg[key] = {
            ...prev,
            key,
            name: prev.name || name,
            path: mainPath,
            machine: null,
            added: true,
          };
        });
        selectProjectFilter(key, {
          autoSwitch: true,
          spaceProjectMap: this.options.spaceProjectMap ?? getSpaceProjectMap(),
        });
        this.close(true);
      } catch {
        this.busy = false;
        cx.notify();
      }
    });
  }

  togglePin(project, cx) {
    updateProjectRegistry(reg => {
      const prev = reg[project.key] ?? {
        key: project.key,
        name: project.name,
        path: project.path,
        machine: project.machine ?? null,
      };
      reg[project.key] = { ...prev, pinned: !prev.pinned };
    });
    cx.notify();
  }

  removeAdded(project, cx) {
    const activeFilter = getProjectFilter();
    updateProjectRegistry(reg => {
      if (project.spaceCount > 0) {
        if (reg[project.key]) reg[project.key] = { ...reg[project.key], added: false, pinned: false };
      } else {
        delete reg[project.key];
      }
    });
    if (project.spaceCount === 0) forgetProject(project.key);
    if (activeFilter === project.key && project.spaceCount === 0) {
      setShared(PROJECT_FILTER_KEY, null);
    }
    cx.notify();
  }

  render(t) {
    const activeFilter = getProjectFilter();
    const totalSpaces = spaces().length;
    const rows = this.items();
    if (this.at >= rows.length) this.at = Math.max(0, rows.length - 1);

    const stop = (_e, cx) => cx.stop_propagation();

    const countBadge = n =>
      h_flex()
        .min_w(24)
        .h(18)
        .px(6)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(9)
        .when(n > 0, el => el.bg(t.raised).text_size(10.5).text_color(t.dim).child(String(n)));

    const actionRow = (row, idx, iconPath, label, rightEl, onClick) => {
      const highlighted = idx === this.at;
      return h_flex()
        .id(`proj-action-${row.id}`)
        .h(34)
        .px(8)
        .gap(10)
        .rounded(8)
        .flex_none()
        .items_center()
        .cursor_pointer()
        .text_color(t.foreground)
        .when(highlighted, el => el.bg(t.hover))
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click(onClick)
        .child(
          h_flex().w(22).flex_none().items_center().justify_center().child(svg(iconPath).size(15).text_color(t.muted)),
        )
        .child(div().flex_1().min_w(0).truncate().text_size(13).child(label))
        .when(Boolean(rightEl), el => el.child(rightEl));
    };

    const projectRows = [];
    rows.forEach((row, idx) => {
      if (row.kind === "add") {
        projectRows.push(
          actionRow(
            row,
            idx,
            "mods/studio-side/icons/folder-plus.svg",
            this.busy ? "Choosing folder…" : "Add project",
            null,
            (_e, cx) => this.addProject(cx),
          ),
        );
        return;
      }
      if (row.kind === "all") {
        const isAll = activeFilter === null;
        const right = h_flex()
          .gap(6)
          .items_center()
          .flex_none()
          .when(isAll, el => el.child(svg("mods/workspace-chrome/check.svg").size(14).text_color(t.accent)))
          .child(countBadge(totalSpaces));
        projectRows.push(
          actionRow(row, idx, "mods/studio-side/icons/folder.svg", "All projects", right, () => {
            selectProjectFilter(null, { autoSwitch: false });
            this.close(true);
          }),
        );
        projectRows.push(div().mx(6).my(4).h(1).flex_none().bg(t.border));
        return;
      }

      const p = row.project;
      const isSelected = activeFilter === p.key;
      const highlighted = idx === this.at;
      const hovered = this.hoveredKey === p.key;

      const mainRow = h_flex()
        .id(`proj-row-${idx}`)
        .h(36)
        .px(8)
        .gap(10)
        .rounded(8)
        .flex_none()
        .items_center()
        .cursor_pointer()
        .when(isSelected, el => el.bg(t.selected))
        .when(!isSelected && highlighted, el => el.bg(t.hover))
        .hover(s => s.bg(isSelected ? t.selected : t.hover))
        .on_hover((over, cx) => {
          const next = over ? p.key : this.hoveredKey === p.key ? null : this.hoveredKey;
          if (next !== this.hoveredKey) {
            this.hoveredKey = next;
            cx.notify();
          }
        })
        .on_mouse_down("left", stop)
        .on_click(() => {
          selectProjectFilter(p.key, {
            autoSwitch: true,
            spaceProjectMap: this.options.spaceProjectMap ?? getSpaceProjectMap(),
          });
          this.close(true);
        })
        .child(
          projectBadge(t, p, {
            size: 22,
            fontSize: 10,
            radius: 6,
            selected: isSelected,
            ringBg: isSelected ? t.selected : t.popover,
          }),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .justify_center()
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  div()
                    .min_w(0)
                    .truncate()
                    .text_size(13)
                    .when(isSelected, el => el.font_medium())
                    .text_color(isSelected ? t.foreground : t.muted)
                    .child(p.name),
                )
                .when(Boolean(p.machine), el =>
                  el.child(
                    div()
                      .flex_none()
                      .px(5)
                      .h(16)
                      .flex()
                      .items_center()
                      .rounded(4)
                      .bg(t.raised)
                      .text_size(10)
                      .text_color(t.dim)
                      .child(p.machine),
                  ),
                ),
            ),
        )
        .when(p.blockedCount > 0, el =>
          el.child(
            div()
              .size(7)
              .rounded_full()
              .flex_none()
              .bg(t.blocked)
              .tooltip(`${p.blockedCount} agent${p.blockedCount === 1 ? "" : "s"} need attention`),
          ),
        )
        .when(hovered && p.added && p.spaceCount === 0, el =>
          el.child(
            h_flex()
              .id(`proj-rm-${idx}`)
              .size(24)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(6)
              .text_color(t.dim)
              .hover(s => s.bg(t.raised).text_color(t.blocked))
              .tooltip("Remove project")
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.removeAdded(p, cx);
              })
              .child(svg("mods/workspace-chrome/x.svg").size(12.5)),
          ),
        )
        .when(hovered || p.pinned, el =>
          el.child(
            h_flex()
              .id(`proj-pin-${idx}`)
              .size(24)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(6)
              .text_color(p.pinned ? t.accent : t.dim)
              .hover(s => s.bg(t.raised).text_color(p.pinned ? t.accent : t.foreground))
              .tooltip(p.pinned ? "Unpin project" : "Pin project")
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.togglePin(p, cx);
              })
              .child(svg(`mods/workspace-chrome/${p.pinned ? "pin-off" : "pin"}.svg`).size(13.5)),
          ),
        )
        .child(countBadge(p.spaceCount));

      projectRows.push(mainRow);
    });

    if (rows.length === 0) {
      projectRows.push(
        v_flex()
          .py(24)
          .items_center()
          .justify_center()
          .gap(6)
          .child(div().text_size(12.5).text_color(t.dim).child("No matching projects")),
      );
    }

    return v_flex()
      .id("studio-project-picker")
      .track_focus(this.handle)
      .size_full()
      .min_h(0)
      .p(8)
      .gap(6)
      .bg(t.popover)
      .text_size(13)
      .on_mouse_down_out(() => {
        setShared(PICKER_STATE_KEY, { id: null, closedAt: Date.now() });
      })
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.close(true);
          cx.stop_propagation();
          return;
        }
        if ((e.key === "down" || e.key === "up") && rows.length) {
          this.at = (this.at + (e.key === "down" ? 1 : rows.length - 1)) % rows.length;
          this.scroll.scroll_to_item(this.at);
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (e.key === "enter") {
          this.activateHighlighted(cx);
          cx.stop_propagation();
        }
      })
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(10)
          .gap(8)
          .items_center()
          .border_b(1.5)
          .border_color(this.inputFocused ? t.accent : t.border)
          .child(svg("mods/workspace-chrome/search.svg").size(14.5).flex_none().text_color(t.dim))
          .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground))
          .when(Boolean(this.query), el =>
            el.child(
              div()
                .id("proj-clear-query")
                .size(18)
                .flex()
                .items_center()
                .justify_center()
                .rounded_full()
                .text_color(t.dim)
                .hover(s => s.bg(t.hover).text_color(t.foreground))
                .cursor_pointer()
                .on_mouse_down("left", stop)
                .on_click((_e, cx) => {
                  this.input.set_value("");
                  this.query = "";
                  this.at = 0;
                  this.input.focus();
                  cx.notify();
                })
                .child(svg("mods/workspace-chrome/x.svg").size(11)),
            ),
          ),
      )
      .child(
        v_flex()
          .id("proj-list")
          .flex_1()
          .min_h(0)
          .gap(2)
          .overflow_y_scroll()
          .track_scroll(this.scroll)
          .children(projectRows),
      );
  }
}
