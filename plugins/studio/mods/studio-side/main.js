import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import {
  agents,
  checking,
  closeOverlay,
  layout,
  layoutOptions,
  nextCommand,
  openOverlay,
  props,
  run,
  setShared,
  settings,
  shared,
  spaces,
  theme,
  updates,
  window,
} from "herdr";
import { AgentList, groupedBySpace, partitionAgentsByProject } from "./agents.js";
import { SidebarMenu, icon } from "./menus.js";
import {
  PICKER_STATE_KEY,
  ProjectPicker,
  buildProjectsList,
  clearReturnTo,
  getProjectFilter,
  getReturnTo,
  getSpaceProjectMap,
  jumpToCrossProjectAgent,
  projectBadge,
  returnToPrevious,
  selectProjectFilter,
} from "./projects.js";
import { SpaceList } from "./spaces.js";
import {
  SIDEBAR,
  DEFAULT_SIDEBAR_WIDTH,
  expanded,
  findNode,
  sidebarMode,
  rememberWidth,
  toggleSidebar,
} from "./sidebar.js";

const WIN_HEIGHT_KEY = "studio.winH";
const panelHeights = { spaces: 0, agents: 0 };

function recordPanelHeight(part, logicalH) {
  if (!Number.isFinite(logicalH) || logicalH <= 0) return;
  panelHeights[part] = logicalH;
  if (panelHeights.spaces > 0 && panelHeights.agents > 0) {
    const total = Math.round(panelHeights.spaces + panelHeights.agents + 80);
    const prev = shared(WIN_HEIGHT_KEY);
    if (typeof prev !== "number" || Math.abs(prev - total) >= 4) {
      setShared(WIN_HEIGHT_KEY, total);
    }
  }
}

export default class StudioSide extends View {
  init(_props, cx) {
    const options = props();
    if (options?.menu === "projects") {
      this.picker = new ProjectPicker(options, cx);
      this.pickerOverlayId = options?.overlay ?? null;
      if (!checking() && this.pickerOverlayId) {
        setShared(PICKER_STATE_KEY, { id: this.pickerOverlayId, closedAt: 0 });
      }
      return;
    }
    if (options?.menu) {
      this.menu = new SidebarMenu(options, cx);
      return;
    }
    this.part = options?.part ?? "spaces";
    const persist = !checking();
    if (this.part === "spaces") {
      this.spaces = new SpaceList(cx, persist);
      this.scroll = ScrollHandle.new();
      if (persist) {
        cx.spawn(async cx => {
          for (;;) {
            const cmd = await nextCommand();
            if (cmd === "project-picker") {
              const root = layout();
              const node = findNode(root, SIDEBAR.id);
              const w = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
              const inTopBar = !(window()?.platform === "macos" && !window()?.fullscreen);
              this.openProjectPicker(null, w, inTopBar);
              cx.notify();
            } else if (cmd === "return-back") {
              returnToPrevious();
              cx.notify();
            }
          }
        });
      }
    } else if (this.part === "agents") {
      this.agents = new AgentList(cx, persist);
    }
  }

  close() {
    if (this.picker) {
      const cur = shared(PICKER_STATE_KEY);
      const id = props()?.overlay ?? this.pickerOverlayId;
      if (cur && (!id || cur.id === id)) {
        setShared(PICKER_STATE_KEY, { id: null, closedAt: cur.closedAt || Date.now() });
      }
    }
  }

  activeProject(spaceProjectMap) {
    const key = getProjectFilter();
    if (!key) return null;
    const list = buildProjectsList(spaceProjectMap ?? getSpaceProjectMap(), spaces(), agents());
    return list.find(p => p.key === key) ?? null;
  }

  openProjectPicker(e, width, inTop = false) {
    const state = shared(PICKER_STATE_KEY);
    if (state?.id) {
      setShared(PICKER_STATE_KEY, { id: null, closedAt: 0 });
      closeOverlay(state.id);
      return;
    }
    if (state?.closedAt && Date.now() - state.closedAt < 400) {
      setShared(PICKER_STATE_KEY, { id: null, closedAt: 0 });
      return;
    }
    const zoom = settings()?.zoom ?? 1;
    const sidebarW = width ?? DEFAULT_SIDEBAR_WIDTH;
    const popupW = Math.max(264, Math.min(312, Math.round(sidebarW - 16)));
    const yLogical = inTop ? 44 : e?.position ? Math.round(e.position.y / zoom + 18) : 84;
    const at = { x: Math.round(8 * zoom), y: Math.round(yLogical * zoom) };

    const spaceProjectMap = this.spaces?.spaceProjectMap ?? getSpaceProjectMap();
    const projectCount = buildProjectsList(spaceProjectMap, spaces(), agents()).length;
    const contentHeight = projectCount > 0 ? 143 + projectCount * 38 : 206;
    const measuredWindowH =
      typeof shared(WIN_HEIGHT_KEY) === "number"
        ? shared(WIN_HEIGHT_KEY)
        : panelHeights.spaces + panelHeights.agents + 80;
    const maxHeight = measuredWindowH > 260 ? Math.max(220, Math.floor(measuredWindowH - yLogical - 12)) : 720;
    const popupH = Math.min(contentHeight, maxHeight);

    const id = openOverlay({
      mod: "studio-side",
      kind: "popup",
      width: popupW,
      height: popupH,
      at,
      props: {
        menu: "projects",
        spaceProjectMap,
      },
    });
    setShared(PICKER_STATE_KEY, { id, closedAt: 0 });
  }

  newSpaceAction() {
    const proj = this.activeProject(this.spaces?.spaceProjectMap);
    if (proj?.path) run("space.new", { folder: proj.path, machine: proj.machine ?? "" });
    else run("space.new");
  }

  newWorktreeAction() {
    const map = this.spaces?.spaceProjectMap ?? getSpaceProjectMap();
    const proj = this.activeProject(map);
    const allSpaces = spaces();
    if (proj) {
      const targetSpace =
        allSpaces.find(s => s.active && map[s.id]?.key === proj.key) ??
        allSpaces.find(s => map[s.id]?.key === proj.key);
      openOverlay({
        mod: "worktree",
        kind: "dialog",
        width: 440,
        height: 260,
        props: {
          ...(targetSpace ? { space: targetSpace.id } : {}),
          ...(proj.path ? { folder: proj.path, machine: proj.machine ?? null } : {}),
          action: "new",
        },
      });
      return;
    }
    const active = allSpaces.find(s => s.active);
    openOverlay({
      mod: "worktree",
      kind: "dialog",
      width: 440,
      height: 260,
      props: { space: active?.id, action: "new" },
    });
  }

  button(t, id, glyph, label, action) {
    return h_flex()
      .id(id)
      .size(26)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(7)
      .text_color(t.dim)
      .hover(s => s.bg(t.hover).text_color(t.foreground))
      .cursor_pointer()
      .tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(icon(glyph, 15));
  }

  filterTrigger(t, activeProj, width, compact = false) {
    const stop = (_e, cx) => cx.stop_propagation();
    const tip = activeProj
      ? `Project: ${activeProj.name} (click to switch · right-click for all)`
      : "Filter projects (All projects)";
    return h_flex()
      .id(compact ? "studio-filter-rail" : "studio-filter-btn")
      .size(30)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(8)
      .cursor_pointer()
      .tooltip(tip)
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .when(!activeProj, el => el.text_color(t.muted))
      .hover(s => s.bg(t.selected).text_color(t.foreground))
      .on_mouse_down("left", stop)
      .on_click(e => this.openProjectPicker(e, width, false))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        if (activeProj) selectProjectFilter(null, { autoSwitch: false });
      })
      .child(
        activeProj
          ? projectBadge(t, activeProj, { size: 20, fontSize: 9.5, radius: 5 })
          : svg("mods/studio-side/icons/folder.svg").size(14.5),
      );
  }

  projectToolbar(t, width, activeProj, inTop = false, showToggle = false) {
    const stop = (_e, cx) => cx.stop_propagation();
    const pickerOpen = Boolean(shared(PICKER_STATE_KEY)?.id);
    const switcherTip = activeProj
      ? `Project: ${activeProj.name} (click to switch · right-click for all)`
      : "Switch project filter (All projects)";
    const toggleLabel = sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    return h_flex()
      .flex_none()
      .when(inTop, el => el.size_full().px(8))
      .when(!inTop, el => el.px(8).pb(6))
      .gap(6)
      .items_center()
      .child(
        h_flex()
          .id("studio-project-switcher")
          .h(30)
          .flex_1()
          .min_w(0)
          .items_center()
          .px(8)
          .gap(8)
          .rounded(8)
          .bg(pickerOpen ? t.selected : t.raised)
          .border_1()
          .border_color(pickerOpen ? t.accent : t.border)
          .hover(s => s.bg(pickerOpen ? t.selected : t.hover))
          .cursor_pointer()
          .tooltip(switcherTip)
          .on_mouse_down("left", stop)
          .on_click(e => this.openProjectPicker(e, width, inTop))
          .on_mouse_down("right", (_e, cx) => {
            cx.stop_propagation();
            if (activeProj) selectProjectFilter(null, { autoSwitch: false });
          })
          .child(
            activeProj
              ? projectBadge(t, activeProj, { size: 18, fontSize: 9, radius: 5 })
              : svg("mods/studio-side/icons/folder.svg").size(14.5).flex_none().text_color(t.muted),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(12.5)
              .when(Boolean(activeProj), el => el.font_medium().text_color(t.foreground))
              .when(!activeProj, el => el.text_color(t.muted))
              .child(activeProj ? activeProj.name : "All projects"),
          )
          .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.dim)),
      )
      .child(
        h_flex()
          .id("studio-new-worktree")
          .size(30)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(t.border)
          .text_color(t.muted)
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .cursor_pointer()
          .tooltip(activeProj ? `New worktree in ${activeProj.name}` : "New worktree")
          .on_mouse_down("left", stop)
          .on_click(() => this.newWorktreeAction())
          .child(svg("mods/workspace-chrome/git-branch.svg").size(14)),
      )
      .child(
        h_flex()
          .id("studio-compose-space")
          .size(30)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(t.border)
          .text_color(t.muted)
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .cursor_pointer()
          .tooltip(activeProj ? `New space in ${activeProj.name}` : "New space")
          .on_mouse_down("left", stop)
          .on_click(() => this.newSpaceAction())
          .child(svg("mods/studio-side/icons/compose.svg").size(14)),
      )
      .when(showToggle, el => el.child(this.button(t, "sheet-sidebar-toggle", "sidebar", toggleLabel, toggleSidebar)));
  }

  top(t, narrow, mac, width) {
    const hasLights = mac && !window()?.fullscreen;
    const showToggle = layoutOptions().sidebar_toggle === true;
    const toggleLabel = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    if (narrow) {
      const rail = h_flex().size_full().justify_center();
      return !showToggle || (hasLights && window()?.titlebar === "none")
        ? rail
        : rail.items_center().child(this.button(t, "sheet-sidebar-toggle", "sidebar", toggleLabel, toggleSidebar));
    }
    if (hasLights) {
      return showToggle
        ? h_flex()
            .size_full()
            .pr(8)
            .items_center()
            .justify_end()
            .child(this.button(t, "sheet-sidebar-toggle", "sidebar", toggleLabel, toggleSidebar))
        : h_flex().size_full();
    }
    const activeProj = this.activeProject(getSpaceProjectMap());
    return this.projectToolbar(t, width, activeProj, true, showToggle);
  }

  agentsHeading(t, scoped, otherBlocked) {
    const blockedCount = scoped.filter(a => a.status === "blocked").length;
    const doneCount = scoped.filter(a => a.status === "done").length;
    const jumpOther = () => {
      const first = otherBlocked[0];
      if (!first) return;
      jumpToCrossProjectAgent(first.agent, first.project);
    };
    return h_flex()
      .flex_1()
      .min_w(0)
      .gap(6)
      .items_center()
      .child(div().flex_none().child("Agents"))
      .when(scoped.length > 0, el =>
        el.child(
          div()
            .flex_none()
            .px(5)
            .h(16)
            .flex()
            .items_center()
            .rounded(8)
            .bg(t.raised)
            .text_size(10)
            .text_color(t.dim)
            .child(String(scoped.length)),
        ),
      )
      .when(blockedCount > 0, el =>
        el.child(
          div().flex_none().text_size(11).font_medium().text_color(t.blocked).child(`${blockedCount} needs you`),
        ),
      )
      .when(doneCount > 0, el =>
        el.child(div().flex_none().text_size(11).font_medium().text_color(t.done).child(`${doneCount} unread`)),
      )
      .when(otherBlocked.length > 0, el =>
        el.child(
          h_flex()
            .id("studio-other-blocked")
            .flex_none()
            .h(18)
            .px(6)
            .gap(4)
            .rounded(9)
            .items_center()
            .bg(t.blocked + "22")
            .border_1()
            .border_color(t.blocked + "44")
            .text_size(10)
            .font_semibold()
            .text_color(t.blocked)
            .cursor_pointer()
            .hover(s => s.bg(t.blocked + "33"))
            .tooltip(
              `${otherBlocked.length} agent${otherBlocked.length === 1 ? "" : "s"} need attention in other projects`,
            )
            .on_click(jumpOther)
            .child(`! ${otherBlocked.length} other`),
        ),
      );
  }

  returnBar(t) {
    const ret = getReturnTo();
    if (!ret || getProjectFilter() === ret.filterKey) return null;
    const detail = ret.spaceName && ret.spaceName !== ret.projectName ? ` · ${ret.spaceName}` : "";
    const label = `Back to ${ret.projectName}${detail}`;
    const stop = (_e, cx) => cx.stop_propagation();
    return h_flex()
      .id("studio-return-bar")
      .mx(8)
      .mt(4)
      .mb(2)
      .h(30)
      .pl(9)
      .pr(5)
      .gap(6)
      .rounded(8)
      .flex_none()
      .items_center()
      .bg(t.accent + "1a")
      .border_1()
      .border_color(t.accent + "44")
      .cursor_pointer()
      .hover(s => s.bg(t.accent + "28"))
      .tooltip(`Return to ${ret.projectName}${detail}`)
      .on_click(() => returnToPrevious())
      .child(div().flex_none().text_size(12).font_semibold().text_color(t.accent).child("←"))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_medium().text_color(t.foreground).child(label))
      .child(
        h_flex()
          .id("studio-return-dismiss")
          .size(20)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(5)
          .text_color(t.dim)
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Stay here")
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            clearReturnTo();
          })
          .child(svg("mods/workspace-chrome/x.svg").size(11)),
      );
  }

  heading(t, title) {
    return h_flex()
      .h(28)
      .flex_none()
      .px(8)
      .items_center()
      .justify_between()
      .text_size(11.5)
      .font_medium()
      .text_color(t.dim)
      .child(title);
  }

  footer(t, narrow) {
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const label = machine ?? "This computer";
    const openMachines = () =>
      openOverlay({ mod: "studio-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } });
    const { app, mode } = updates();
    const settingsBtn = this.button(t, "sheet-settings", "settings", "Settings", () => run("app.settings"))
      .relative()
      .when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el =>
        el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)),
      );
    if (narrow)
      return h_flex()
        .size_full()
        .items_center()
        .justify_center()
        .child(this.button(t, "sheet-machines", machine ? "server" : "monitor", label, openMachines).w(22))
        .child(settingsBtn.w(22));

    return h_flex()
      .size_full()
      .px(8)
      .items_center()
      .justify_between()
      .border_t(1)
      .border_color(t.border)
      .child(
        h_flex()
          .id("sheet-machines")
          .h(28)
          .min_w(0)
          .px(8)
          .gap(8)
          .items_center()
          .rounded(7)
          .text_size(12.5)
          .text_color(t.muted)
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .cursor_pointer()
          .on_click(openMachines)
          .child(icon(machine ? "server" : "monitor", 14.5))
          .child(div().min_w(0).truncate().child(label))
          .child(icon("chevron-down", 12)),
      )
      .child(settingsBtn);
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0) this.scroll.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  spaceList(t, narrow, mac, width) {
    const allSpaces = spaces();
    const spaceRows = this.spaces.rows(t, narrow, allSpaces);
    const activeProj = this.activeProject(this.spaces.spaceProjectMap);
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }

    const visibleCount = activeProj ? activeProj.spaceCount : allSpaces.length;
    const spacesHeadingTitle = narrow
      ? ""
      : h_flex()
          .min_w(0)
          .gap(6)
          .items_center()
          .child("Spaces")
          .when(visibleCount > 0, el =>
            el.child(
              div()
                .flex_none()
                .px(5)
                .h(16)
                .flex()
                .items_center()
                .rounded(8)
                .bg(t.raised)
                .text_size(10)
                .text_color(t.dim)
                .child(String(visibleCount)),
            ),
          );

    const spacesHeadingRight = narrow
      ? this.button(t, "sheet-new-space", "plus", activeProj ? `New space in ${activeProj.name}` : "New space", () =>
          this.newSpaceAction(),
        )
      : h_flex()
          .gap(2)
          .items_center()
          .flex_none()
          .when(Boolean(activeProj), el =>
            el.child(
              h_flex()
                .id("studio-clear-project-chip")
                .h(22)
                .px(6)
                .rounded(6)
                .items_center()
                .text_size(11)
                .text_color(t.dim)
                .hover(s => s.bg(t.hover).text_color(t.foreground))
                .cursor_pointer()
                .tooltip("Show all projects")
                .on_click(() => selectProjectFilter(null, { autoSwitch: false }))
                .child("All"),
            ),
          );

    const hasLights = mac && !window()?.fullscreen;
    return v_flex()
      .id("studio-spaces-root")
      .size_full()
      .min_h(0)
      .text_size(13)
      .on_size_change(size => {
        recordPanelHeight("spaces", size.height / (settings()?.zoom ?? 1));
      })
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      .when(!narrow && hasLights, el => el.child(this.projectToolbar(t, width, activeProj, false, false)))
      .when(narrow, el =>
        el.child(
          h_flex()
            .flex_none()
            .pb(4)
            .justify_center()
            .child(this.filterTrigger(t, activeProj, width, true)),
        ),
      )
      .child(
        this.heading(t, spacesHeadingTitle)
          .mx(narrow ? 0 : 4)
          .when(narrow, el => el.justify_center().px(0))
          .child(spacesHeadingRight),
      )
      .child(
        v_flex()
          .id("sheet-spaces")
          .flex_1()
          .min_h(0)
          .px(narrow ? 0 : 8)
          .pt(2)
          .pb(6)
          .gap(2)
          .overflow_y_scrollbar()
          .mode("hover")
          .track_scroll(this.scroll)
          .on_size_change((_size, cx) => {
            if (this.spaces.activeAt < 0) return;
            this.revealSpace();
            cx.notify();
          })
          .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx))
          .children(spaceRows),
      );
  }

  agentList(t, narrow) {
    const grouped = groupedBySpace();
    const { visible, otherBlocked, filtered, scope } = partitionAgentsByProject(agents());
    const returnBanner = narrow ? null : this.returnBar(t);
    const sort = this.button(
      t,
      "sheet-agent-sort",
      grouped ? "layers" : "clock",
      `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`,
      () => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }),
    );

    return v_flex()
      .id("studio-agents-root")
      .size_full()
      .min_h(0)
      .text_size(13)
      .on_size_change(size => {
        recordPanelHeight("agents", size.height / (settings()?.zoom ?? 1));
      })
      .when(!narrow, el =>
        el.child(
          this.heading(t, this.agentsHeading(t, visible, otherBlocked))
            .mx(4)
            .mt(6)
            .child(sort),
        ),
      )
      .when(Boolean(returnBanner), el => el.child(returnBanner))
      .when(!narrow && visible.length === 0, el =>
        el.child(
          div()
            .px(14)
            .pt(6)
            .text_size(12)
            .line_height("18px")
            .text_color(t.dim)
            .tooltip("Older versions and agents inside tmux may not report it.")
            .child(filtered && scope === "project" ? "No active agents in this project." : "No active agents."),
        ),
      )
      .child(
        v_flex()
          .id("sheet-agents")
          .flex_1()
          .min_h(0)
          .px(narrow ? 0 : 8)
          .pt(2)
          .pb(6)
          .gap(2)
          .overflow_y_scrollbar()
          .mode("hover")
          .children(this.agents.rows(t, narrow, visible)),
      )
      .when(narrow, el =>
        el.child(
          h_flex()
            .h(28)
            .flex_none()
            .items_center()
            .justify_center()
            .child(
              div()
                .id("sheet-agents-expand")
                .text_color(t.dim)
                .hover(s => s.text_color(t.foreground))
                .tooltip("Expand sidebar")
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }

  render() {
    const t = theme();
    if (this.picker) return this.picker.render(t);
    if (this.menu) return this.menu.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top":
        return this.top(t, narrow, window()?.platform === "macos", width);
      case "foot":
        return this.footer(t, narrow);
      case "agents":
        return this.agents ? this.agentList(t, narrow) : div().size_full();
      default:
        return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos", width) : div().size_full();
    }
  }
}
