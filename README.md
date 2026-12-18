# herdr-plugins

A personal collection of custom **Layouts**, **Mods**, and **config** for [Herdr](https://herdr.dev) — structured so you can quickly restore your full Herdr App workspace on any machine.

## Included

| Package | Type | Description |
|---|---|---|
| [`studio/`](./studio) | Layout | **Herdr Studio** — Project-scoped Spaces with Git worktree grouping, T3 Code–style project switcher, smart cross-project active Agents inbox with one-click Return anchor, and floating rounded tabs. |
| [`auto-title/`](./auto-title) | Layout | **Herdr (Auto Title)** — Drop-in clone of Herdr's default `main` layout (`main-auto-title`, `sheet-side-auto`, `sheet-tabs-auto`) with OSC 7501 `report.msg` live title fallback for agents whose OSC title stays generic (e.g. `agy`). |
| [`prefix/`](./prefix) | Mod | **Prefix** — The herdr TUI's prefix mode for the app: press `Ctrl+B`, then one key, to focus, swap, split, close, and zoom panes, switch and rename tabs and Spaces, or open the picker, Settings, and the keys dialog. Includes [`prefix/keys.json`](./prefix/keys.json). |
| [`config/`](./config) | Config | Personal `settings.json` defaults (dark appearance, `Iosevka Nerd Font Propo` 14pt, zoom `1.1`, sounds off, and per-layout Look options). |

## Quick Restore on a New Machine

1. Install and launch **Herdr App** once so it initializes `~/.config/herdr-app/keys.json` with your OS default shortcuts.
2. Clone this repo and run the one-command restore script:

```bash
git clone https://github.com/levelio/herdr-plugins.git
cd herdr-plugins
./scripts/restore.sh
```

What `./scripts/restore.sh` does:
- Copies all custom layouts and mods (`studio`, `auto-title`, `prefix`) into `~/.config/herdr-app`.
- Merges package keybindings (`Ctrl+B` → `mod.open:prefix` in `global` & `terminal`) into `~/.config/herdr-app/keys.json` without overwriting your OS defaults.
- Deep-merges [`config/settings.json`](./config/settings.json) into `~/.config/herdr-app/settings.json` while preserving machine-specific keys (`core`, `wsl`, `worktrees`).
- Switches the running Herdr window to the `studio` layout (or prints the switch command if Herdr isn't open).

Useful flags:
```bash
./scripts/restore.sh --link                  # symlink packages for live editing
./scripts/restore.sh --no-settings           # install plugins + keys only
./scripts/restore.sh --layout main-auto-title # switch to main-auto-title instead of studio
```

> **Font note:** `config/settings.json` uses `Iosevka Nerd Font Propo`. Install it on your machine (e.g. `brew install --cask font-iosevka-nerd-font` on macOS) or change the font in Herdr Settings.

## Selective Install

Install individual packages into `~/.config/herdr-app`:

```bash
./scripts/install.sh studio
./scripts/install.sh auto-title
./scripts/install.sh prefix     # also merges Ctrl+B into keys.json if it exists
```

Then switch layouts in Herdr (`Cmd/Ctrl+Shift+L` or `herdr-app do layout.switch --name studio`).

> **Using an AI coding agent?** Point your agent at [`studio/RECIPE.md`](./studio/RECIPE.md), [`auto-title/RECIPE.md`](./auto-title/RECIPE.md), or [`prefix/RECIPE.md`](./prefix/RECIPE.md).

## Development Workflow

This repository is structured as a Herdr monorepo: each top-level package folder (`studio/`, `auto-title/`, `prefix/`, ...) is a self-contained Layout or Mod following the official `herdr-layout` / `herdr-mod` convention.

```bash
# Validate every mod in the repository with herdr-app check
./scripts/check.sh

# Sync local edits into ~/.config/herdr-app (triggers Herdr live hot-reload)
./scripts/install.sh studio

# Or symlink for direct editing (test whether your OS watcher follows symlinks)
./scripts/install.sh --link studio
```

### Adding a New Mod or Layout

1. Create a new top-level folder `<name>/`.
2. Add `mods/<name>/` (and `layouts/<name>.json` if it is a Layout, plus `keys.json` if it needs shortcut bindings).
3. Add `<name>/RECIPE.md`.
4. Run `./scripts/check.sh` to verify all mods load cleanly.

## License

[Apache-2.0](./LICENSE)
