// herdr TUI's prefix mode, for the app. Press ctrl+b, then one key.
// Bind it in keys.json (both sections, so a terminal with focus still gives it up):
//   "global":   { "ctrl-b": "mod.open:prefix" }
//   "terminal": { "ctrl-b": "mod.open:prefix" }
// The keys follow the TUI's defaults (`herdr --default-config`, [keys]); the ones
// the app has no command for are named at the bottom and left out.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme } from "herdr";

// keys: the chords this row answers, as spelled in chordOf(). glyph: what it
// prints. go(chord): the command and its arguments. column: which one it sits in.
const BINDINGS = [
  // panes
  { keys: ["h"], glyph: "h", label: "focus left", go: () => ["pane.go", { direction: "left" }], column: "panes" },
  { keys: ["j"], glyph: "j", label: "focus down", go: () => ["pane.go", { direction: "down" }], column: "panes" },
  { keys: ["k"], glyph: "k", label: "focus up", go: () => ["pane.go", { direction: "up" }], column: "panes" },
  { keys: ["l"], glyph: "l", label: "focus right", go: () => ["pane.go", { direction: "right" }], column: "panes" },
  {
    keys: ["shift-h"],
    glyph: "H",
    label: "swap left",
    go: () => ["pane.swap", { direction: "left" }],
    column: "panes",
  },
  {
    keys: ["shift-j"],
    glyph: "J",
    label: "swap down",
    go: () => ["pane.swap", { direction: "down" }],
    column: "panes",
  },
  { keys: ["shift-k"], glyph: "K", label: "swap up", go: () => ["pane.swap", { direction: "up" }], column: "panes" },
  {
    keys: ["shift-l"],
    glyph: "L",
    label: "swap right",
    go: () => ["pane.swap", { direction: "right" }],
    column: "panes",
  },
  { keys: ["tab"], glyph: "Tab", label: "next agent", go: () => ["agent.next", {}], column: "panes" },
  { keys: ["shift-tab"], glyph: "Shift+Tab", label: "prev agent", go: () => ["agent.prev", {}], column: "panes" },
  { keys: ["v"], glyph: "v", label: "split right", go: () => ["pane.split", { direction: "right" }], column: "panes" },
  {
    keys: ["minus"],
    glyph: "-",
    label: "split down",
    go: () => ["pane.split", { direction: "down" }],
    column: "panes",
  },
  { keys: ["x"], glyph: "x", label: "close pane", go: () => ["pane.close", {}], column: "panes" },
  { keys: ["z"], glyph: "z", label: "zoom", go: () => ["pane.zoom", {}], column: "panes" },
  // tabs
  { keys: ["c"], glyph: "c", label: "new tab", go: () => ["tab.new", {}], column: "tabs" },
  { keys: ["shift-t"], glyph: "Shift+t", label: "rename tab", go: () => ["tab.rename", {}], column: "tabs" },
  { keys: ["p"], glyph: "p", label: "previous tab", go: () => ["tab.prev", {}], column: "tabs" },
  { keys: ["n"], glyph: "n", label: "next tab", go: () => ["tab.next", {}], column: "tabs" },
  {
    keys: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
    glyph: "1–9",
    label: "tab 1…9",
    go: chord => ["tab.select", { index: Number(chord) }],
    column: "tabs",
  },
  { keys: ["shift-x"], glyph: "Shift+x", label: "close tab", go: () => ["tab.close", {}], column: "tabs" },
  // spaces and the app
  { keys: ["shift-n"], glyph: "Shift+n", label: "new space", go: () => ["space.new", {}], column: "spaces" },
  { keys: ["shift-w"], glyph: "Shift+w", label: "rename space", go: () => ["space.rename", {}], column: "spaces" },
  { keys: ["shift-d"], glyph: "Shift+d", label: "close space", go: () => ["space.close", {}], column: "spaces" },
  { keys: ["w"], glyph: "w", label: "go to…", go: () => ["mod.open", { name: "picker" }], column: "spaces" },
  { keys: ["f"], glyph: "f", label: "command bar", go: () => ["mod.open", { name: "picker" }], column: "spaces" },
  {
    keys: ["b"],
    glyph: "b",
    label: "toggle sidebar",
    go: () => ["layout.toggle", { id: "sidebar" }],
    column: "spaces",
  },
  { keys: ["s"], glyph: "s", label: "settings", go: () => ["app.settings", {}], column: "spaces" },
  { keys: ["?"], glyph: "?", label: "keys", go: () => ["app.help", {}], column: "spaces" },
];

const COLUMNS = [
  ["panes", "Panes"],
  ["tabs", "Tabs"],
  ["spaces", "Spaces · app"],
];

// The chord a key event stands for, in the spelling BINDINGS uses:
// "shift-n", "h", "minus", "tab". Modifiers come in GPUI's fixed order.
const KEY_NAMES = { "-": "minus", "=": "equal", ",": "comma", ".": "period", "/": "slash", " ": "space" };

function normalizeKey(key) {
  const k = (key ?? "").toLowerCase();
  return KEY_NAMES[k] ?? k;
}

function chordOf(e) {
  const m = e.modifiers ?? {};
  const parts = [];
  if (m.control) parts.push("ctrl");
  if (m.alt) parts.push("alt");
  if (m.shift) parts.push("shift");
  if (m.platform) parts.push("cmd");
  parts.push(normalizeKey(e.key));
  return parts.join("-");
}

export default class Prefix extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    // The popup's focus lands after its first frame; ask again once it has.
    cx.timer.after(60, () => this.handle.focus());
  }

  close() {
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
    else run("overlay.close");
  }

  // Run the command a chord stands for and leave; an unknown key just leaves.
  act(chord) {
    if (chord === "ctrl-b" || chord === "escape") return this.close();
    const binding = BINDINGS.find(b => b.keys.includes(chord));
    this.close();
    if (binding) run(...binding.go(chord));
  }

  key(e, cx) {
    // "?" is shift+/ on most layouts; the app reports it either way.
    const chord = e.key === "?" ? "?" : chordOf(e);
    this.act(chord);
    cx.stop_propagation();
  }

  row(t, glyph, label) {
    return h_flex()
      .h(19)
      .flex_none()
      .gap(8)
      .items_center()
      .child(div().w(86).flex_none().truncate().text_color(t.accent).font_medium().child(glyph))
      .child(div().flex_1().truncate().text_color(t.muted).child(label));
  }

  render() {
    const t = theme();
    return v_flex()
      .id("prefix")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .min_h(0)
      .p(14)
      .gap(10)
      .bg(t.popover)
      .text_size(12.5)
      .child(
        h_flex()
          .flex_none()
          .h(18)
          .items_center()
          .justify_between()
          .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Ctrl+B"))
          .child(div().text_size(11).text_color(t.dim).child("Esc")),
      )
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .gap(16)
          .items_start()
          .children(
            COLUMNS.map(([column, title]) =>
              v_flex()
                .flex_1()
                .min_w(0)
                .min_h(0)
                .overflow_hidden()
                .child(div().flex_none().pb(3).text_size(10.5).text_color(t.dim).child(title.toUpperCase()))
                .children(BINDINGS.filter(b => b.column === column).map(b => this.row(t, b.glyph, b.label))),
            ),
          ),
      );
  }
}
