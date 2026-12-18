# Herdr (Auto Title)

A lightweight drop-in clone of Herdr's default `main` layout that automatically tracks live conversation titles from OSC 7501 `report.msg` for coding agents whose OSC 0/2 terminal title stays generic (such as Antigravity / `agy`).

## What you see

- Identical look and feel to Herdr's shipped `main` layout (`Herdr (Auto Title)` in the layout switcher).
- Both the **Tab bar** (`sheet-tabs-auto`) and the **Agents sidebar** (`sheet-side-auto`) display the agent's live task/conversation title instead of a generic binary name (`agy`, `pi`, `claude`, `codex`, `opencode`, `gemini`, etc.).

## How it behaves

- **Title priority:**
  1. Explicit user-assigned tab names are always preserved.
  2. Meaningful OSC 0/2 terminal titles are used when they are not generic binary names, paths (`~/` or `/`), terminal addresses, or `user@host` strings.
  3. When the OSC title is generic, falls back to the agent's OSC 7501 `report.msg` title cached per terminal address in `localStorage` (`agent.reportTitles`).
- **Cache lifecycle:**
  - While an agent is `working`, meaningful `report.msg` values are stored as `"topic"` titles.
  - When `done` or `idle`, meaningful `report.msg` values only fill `"fallback"` if no `"topic"` was recorded yet.
  - Cache entries automatically reset when the foreground PID or agent app changes, and are pruned once the terminal closes.
- **Layout options (`Settings > Look`):** Preserves all `main` layout options: `Pane gaps` (`Off`/`4`/`8`/`12`), `Sidebar button` (`Fold to rail`/`Hide`), `Space marks` (`Color`/`Letter`), and `Helpers` (`Show`/`Folded`).

## Built from

- **Layout:** `layouts/main-auto-title.json` (cloned from `main` `v0.1.21`, pointing `sidebar` blocks to `sheet-side-auto` and `tabs` to `sheet-tabs-auto`).
- **Custom mods:**
  - `mods/sheet-side-auto/` — cloned from `sheet-side` (`v0.1.21`), with `syncReportTitles()` / `isTelling()` added to `agents.js` and overlay references updated to `sheet-side-auto`.
  - `mods/sheet-tabs-auto/` — cloned from `sheet-tabs` (`v0.1.21`), with `syncReportTitles()` / `isTelling()` added to `main.js` and asset/overlay references updated to `sheet-tabs-auto`.
- **Shipped mods reused:** `sheet-pane`, `files`, `changes`, `worktree`, `new-menu`, `menu`, `agents`, `machine-add`, `workspace-chrome`.

## Watch out

- `layouts/main-auto-title.json` references `"preview": "mods/sheet-tabs/preview.svg"` from the shipped `sheet-tabs` mod.
- Both `sheet-side-auto` and `sheet-tabs-auto` share the `agent.reportTitles` key in `localStorage` and avoid persisting during `herdr-app check`.

## Done when

- `herdr-app check auto-title/mods/sheet-side-auto` and `herdr-app check auto-title/mods/sheet-tabs-auto` both pass with exit code `0`.
- `herdr-app do layout.switch --name main-auto-title` succeeds and `herdr-app status` reports `"layout": "main-auto-title"` with `"errors": []`.
- Running an agent that emits OSC 7501 `report.msg` updates both the tab title and the Agents sidebar row automatically.
