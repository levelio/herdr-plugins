# Prefix

The herdr TUI's prefix mode, for the Herdr app. Press `Ctrl+B`, then one key, to focus, swap, split, close, and zoom panes; switch and rename tabs and Spaces; or open the picker, Settings, and the keys dialog. A popup lists every chord while you choose.

## What you see

- A popup (`660×348`, `40px` below the top of the window) titled `Ctrl+B`, with an `Esc` hint on the right.
- Three columns of `19px` rows, each an accent-colored key (`86px`) and a muted label (`28` rows in all):
  - **Panes** (`14`): `h` `j` `k` `l` focus left, down, up, right · `H` `J` `K` `L` swap left, down, up, right · `Tab` / `Shift+Tab` next / previous agent · `v` split right · `-` split down · `x` close pane · `z` zoom.
  - **Tabs** (`6`): `c` new tab · `Shift+t` rename tab · `p` / `n` previous / next tab · `1–9` tab by position · `Shift+x` close tab.
  - **Spaces · app** (`8`): `Shift+n` new space · `Shift+w` rename space · `Shift+d` close space · `w` go to… · `f` command bar · `b` toggle sidebar · `s` settings · `?` keys.

## How it behaves

- **Opening:** `mod.open:prefix` opens the popup. It takes focus on its first frame and asks again `60ms` later, so the next key lands on it.
- **One key, then it leaves:** any key closes the popup. A chord listed in `BINDINGS` also runs its command; an unknown key only closes. `Ctrl+B` and `Esc` close without running anything.
- **Chords:** a key is read as `ctrl`-`alt`-`shift`-`cmd`-`key`, lowercased, with `-` `=` `,` `.` `/` and space spelled `minus` `equal` `comma` `period` `slash` `space`. `?` is accepted as itself, since most layouts report it as `shift-/`.
- **Works while a terminal has focus:** the binding sits in both the `global` and the `terminal` sections of `keys.json`, so a focused terminal still gives `Ctrl+B` up.

## Setup

`jsconfig.json` and `gpui-kit.d.ts` are written by Herdr and are not committed. The key binding is not part of the mod; add this line to both sections of `~/.config/herdr-app/keys.json` once:

```json
"global":   { "ctrl-b": "mod.open:prefix" },
"terminal": { "ctrl-b": "mod.open:prefix" }
```

## Built from

- **Mod:** `mods/prefix/` (`main.js`, `mod.json`). `mod.json` opens it as a popup overlay (`kind: "popup"`, `at: "top"`, `offset: 40`, `width: 660`, `height: 348`). It has no layout of its own and works with any layout.
- **Herdr APIs & commands:** `run()`, `props()`, `closeOverlay()`, `theme()`, `cx.focus_handle()`, `cx.timer.after()`, plus the commands `pane.go`, `pane.swap`, `pane.split`, `pane.close`, `pane.zoom`, `agent.next`, `agent.prev`, `tab.new`, `tab.rename`, `tab.prev`, `tab.next`, `tab.select`, `tab.close`, `space.new`, `space.rename`, `space.close`, `mod.open`, `layout.toggle`, `app.settings`, `app.help`, `overlay.close`.
- **Shipped mod reused:** `picker` (behind both `w` and `f`).

## Watch out

- `b` runs `layout.toggle` on the layout node `id: "sidebar"`. A layout with no node by that name has nothing to toggle.
- `w` and `f` open the shipped `picker` mod; without `picker` installed, nothing opens.
- The chords follow the TUI's defaults (`herdr --default-config`, `[keys]`). The ones the app has no command for are left out.

## Done when

- `npm run lint` and `npm run format:check` pass from the repository root.
- `herdr-app check plugins/prefix/mods/prefix` passes with exit code `0`.
- With `ctrl-b` bound in both sections of `keys.json`, `Ctrl+B` opens the popup with its three columns; `Ctrl+B` or `Esc` closes it.
- `Ctrl+B` then `v` splits the focused pane to the right and the popup is gone.
