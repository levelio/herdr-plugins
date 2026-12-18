// Studio's "Go to…" (Cmd+P in the studio layout): Herdr's picker, with tab rows titled the
// way the tab bar titles them (resolveTabLabel) instead of Herdr's "1", "2", "3".
// Opened by studio-tabs main.js on the "go-to" command, which also passes the connected
// machines (`props().machines`); rows come from goToRows.js.

import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { agents, checking, closeOverlay, panes, props, run, shared, spaces, terminals } from "herdr";
import { buildGoToRows, pickableRows } from "./goToRows.js";
import { pickTabLead, resolveTabLabel, syncReportTitles } from "./title.js";

export const GOTO_KEY = "studio.goTo";

// Same space colors as the Spaces sidebar ("space.colors" in shared state), read-only
// here: unassigned spaces get the theme color fewest spaces use, as every shipped mod does.
const DEFAULT_COLOR = "ansi6";
const PROJECT_COLORS = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
const EMOJI =
  /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

function spaceColors() {
  const list = spaces();
  const ids = new Set(list.map(p => p.id));
  const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
  for (const p of list) {
    if (kept[p.id] || p.name === "~") continue;
    const uses = c => Object.values(kept).filter(v => v === c).length;
    kept[p.id] = PROJECT_COLORS.reduce((best, c) => (uses(c) < uses(best) ? c : best));
  }
  return kept;
}

function colorFill(t, space, colors) {
  if (space.name === "~") return t.dim;
  const c = colors[space.id] ?? DEFAULT_COLOR;
  return /^#[0-9a-f]{6}$/i.test(c) ? c : (t[c] ?? t[DEFAULT_COLOR]);
}

export class GoTo {
  constructor(cx, reportTitles, machines = []) {
    this.filter = "";
    this.at = 0;
    this.placed = false;
    this.showEarlier = false;
    this.machines = machines;
    this.scroll = ScrollHandle.new();
    this.pendingScroll = null;
    this.handle = cx.focus_handle();
    this.reportTitles = reportTitles;
    this.input = InputState.new({ placeholder: "Go to a tab, space or agent…" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.at = 0;
      this.pendingScroll = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.activate(cx));
    this.handle.focus();
    this.input.focus();
    cx.timer.after(80, () => this.input.focus());
  }

  close() {
    closeOverlay(props().overlay);
  }

  rows() {
    const byAddr = syncReportTitles(terminals(), this.reportTitles, !checking());
    const allPanes = panes();
    const allSpaces = spaces();
    const titles = {};
    const leads = {};
    for (const w of allSpaces) {
      for (const tab of w.tabs ?? []) {
        const lead = pickTabLead(allPanes, tab.id);
        leads[tab.id] = lead;
        titles[tab.id] = resolveTabLabel(tab, lead, byAddr, this.reportTitles);
      }
    }
    const rows = buildGoToRows({
      spaces: allSpaces,
      agents: agents(),
      terminals: terminals(),
      titles,
      filter: this.filter,
      showEarlier: this.showEarlier,
      machines: this.machines,
    });
    return { rows, leads };
  }

  activate(cx) {
    const sel = pickableRows(this.rows().rows)[this.at];
    if (sel) this.go(sel, cx);
  }

  go(r, cx) {
    if (!r) return;
    if (r.kind === "earlier") {
      this.showEarlier = !this.showEarlier;
      this.input.focus();
      cx.notify();
      return;
    }
    this.close();
    if (r.kind === "ctx") run("tab.select", { id: r.ctx.id });
    else if (r.kind === "new") run("tab.new");
    else if (r.kind === "space") run("space.new", { machine: r.machine ?? "" });
  }

  glyph(t, st) {
    if (st === "working")
      return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
    return div()
      .w(12)
      .flex_none()
      .text_color(t[st] ?? t.dim)
      .child(st === "idle" ? "○" : st ? "●" : "·");
  }

  render(t) {
    const { rows, leads } = this.rows();
    const pickable = pickableRows(rows);
    // Opens on where you are.
    if (!this.placed) {
      this.placed = true;
      this.at = Math.max(
        0,
        pickable.findIndex(r => r.kind === "ctx" && r.w.active && r.ctx.active),
      );
      this.pendingScroll = rows.indexOf(pickable[this.at]);
    }
    this.at = Math.max(0, Math.min(this.at, pickable.length - 1));
    const sel = pickable[this.at];
    const colors = spaceColors();

    const row = r => {
      if (r.kind === "head") {
        return h_flex()
          .px(10)
          .pt(10)
          .pb(3)
          .gap(8)
          .items_center()
          .flex_none()
          .text_size(11)
          .font_semibold()
          .text_color(t.dim)
          .child(
            h_flex()
              .size(18)
              .rounded(5)
              .bg(colorFill(t, r.w, colors))
              .items_center()
              .justify_center()
              .text_size(10.5)
              .font_bold()
              .text_color("#ffffff")
              .child(EMOJI.exec(r.w.name)?.[0] ?? [...r.w.name][0]?.toUpperCase() ?? "?"),
          )
          .child(div().min_w(0).truncate().child(r.w.name));
      }
      if (r.kind === "earlier") {
        return h_flex()
          .id("go-earlier")
          .mt(6)
          .px(10)
          .py(6)
          .border_t(1)
          .border_color(t.border)
          .flex_none()
          .text_size(12)
          .text_color(t.dim)
          .cursor_pointer()
          .when(r === sel, el => el.bg(t.hover).text_color(t.foreground))
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => this.go(r, cx))
          .child(`earlier: ${r.count} quiet space${r.count > 1 ? "s" : ""} ${this.showEarlier ? "▴" : "▾"}`);
      }
      if (r.kind === "empty") {
        return div().py(18).flex_none().text_size(12.5).text_color(t.dim).child("No matching tabs");
      }
      const on = r === sel;
      if (r.kind === "new" || r.kind === "space") {
        const label = r.kind === "new" ? "new tab" : r.machine ? `new space on ${r.machine}` : "new space";
        return h_flex()
          .id(r.kind === "new" ? "go-new" : `go-space-${r.machine ?? "here"}`)
          .mx(4)
          .when(r.kind === "new", el => el.mt(4))
          .px(10)
          .h(32)
          .items_center()
          .rounded(7)
          .gap(8)
          .flex_none()
          .text_color(t.muted)
          .cursor_pointer()
          .when(on, el => el.bg(t.hover))
          .hover(s => s.bg(t.hover))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => this.go(r))
          .child(div().w(12).child("+"))
          .child(label);
      }

      const program = leads[r.ctx.id]?.program;
      const here = r.w.active && r.ctx.active;
      // Agents on the right; an idle tab is titled after its own program, so don't say it twice.
      const names = r.who.length === 1 && r.who[0] === r.label ? "" : r.who.join(" · ");
      const crew = [names, r.team ? `+${r.team}` : ""].filter(Boolean).join("  ");
      return h_flex()
        .id(`go-${r.ctx.id}`)
        .mx(4)
        .px(10)
        .h(32)
        .rounded(7)
        .gap(10)
        .items_center()
        .flex_none()
        .cursor_pointer()
        .when(on, el => el.bg(t.hover))
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => this.go(r))
        .child(this.glyph(t, r.ctx.status))
        .when(Boolean(program?.icon), el =>
          el.child(
            div()
              .size(14)
              .flex_none()
              .child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)),
          ),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_color(t.foreground)
            .when(here, d => d.font_semibold())
            .child(r.label),
        )
        .when(r.twin, el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(String(r.ctx.index))))
        .when(r.ctx.status === "blocked", el =>
          el.child(div().flex_none().text_size(11).text_color(t.blocked).child("needs you")),
        )
        .when(r.ctx.status === "done", el =>
          el.child(div().flex_none().text_size(11).text_color(t.done).child("finished")),
        )
        .when(crew !== "", el =>
          el.child(div().flex_none().max_w(170).truncate().text_size(11).text_color(t.dim).child(crew)),
        );
    };

    return v_flex()
      .id("studio-go-to")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(18)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.close();
          cx.stop_propagation();
          return;
        }
        if ((e.key === "down" || e.key === "up") && pickable.length) {
          this.at = (this.at + (e.key === "down" ? 1 : pickable.length - 1)) % pickable.length;
          this.scroll.scroll_to_item(rows.indexOf(pickable[this.at]));
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (e.key === "d" && e.modifiers.control && sel?.kind === "ctx") {
          run("tab.close", { id: sel.ctx.id });
          cx.stop_propagation();
          cx.notify();
        }
      })
      .child(
        h_flex()
          .items_center()
          .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Go to…"))
          .child(
            div()
              .id("go-esc")
              .px(6)
              .py(2)
              .rounded(5)
              .text_size(11)
              .text_color(t.dim)
              .cursor_pointer()
              .hover(s => s.bg(t.hover).text_color(t.foreground))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => this.close())
              .child("Esc"),
          ),
      )
      .child(
        h_flex()
          .h(34)
          .flex_none()
          .px(10)
          .gap(8)
          .items_center()
          .rounded(9)
          .border_1()
          .border_color(t.border)
          .bg(t.background)
          .child(svg("mods/workspace-chrome/search.svg").size(14.5).flex_none().text_color(t.dim))
          .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground)),
      )
      .child(
        v_flex()
          .id("go-list")
          .flex_1()
          .min_h(0)
          .overflow_y_scroll()
          .track_scroll(this.scroll)
          .on_size_change((_size, cx) => {
            if (this.pendingScroll === null) return;
            this.scroll.scroll_to_item(this.pendingScroll);
            this.pendingScroll = null;
            cx.notify();
          })
          .children(rows.map(row)),
      );
  }
}
