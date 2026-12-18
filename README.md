# herdr-plugins

A personal collection of custom **Layouts**, **Mods**, and **config** for [Herdr](https://herdr.dev) — structured so you can quickly restore your full Herdr App workspace on any machine.

## Included

| Package | Type | Description |
|---|---|---|
| [`plugins/studio/`](./plugins/studio) | Layout | **Herdr Studio** — Project-scoped Spaces with Git worktree grouping, T3 Code–style project switcher (pinned + recently used first), a Go to… on `Cmd+P` whose tab rows are titled like the tab bar, smart cross-project active Agents inbox with one-click Return anchor, and floating rounded tabs. |
| [`plugins/auto-title/`](./plugins/auto-title) | Layout | **Herdr (Auto Title)** — Drop-in clone of Herdr's default `main` layout (`main-auto-title`, `sheet-side-auto`, `sheet-tabs-auto`) with OSC 7501 `report.msg` live title fallback for agents whose OSC title stays generic (e.g. `agy`). |
| [`plugins/prefix/`](./plugins/prefix) | Mod | **Prefix** — The herdr TUI's prefix mode for the app: press `Ctrl+B`, then one key, to focus, swap, split, close, and zoom panes, switch and rename tabs and Spaces, or open the picker, Settings, and the keys dialog. Includes [`plugins/prefix/keys.json`](./plugins/prefix/keys.json). |
| [`config/`](./config) | Config | Personal `settings.json` defaults (dark appearance, `Iosevka Nerd Font Propo` 14pt, zoom `1.1`, sounds off, and per-layout Look options). |

## Prerequisites

Before running `./scripts/restore.sh` on a fresh machine, make sure the following are installed:

### 1. Herdr App (`>= 0.1.21`) & `herdr-core` (`hc`)
- Install [Herdr](https://herdr.dev) and **launch Herdr App at least once** before restoring.
  - First launch initializes `~/.config/herdr-app/` with the shipped mods (`workspace-chrome`, `sheet-pane`, `sheet-tabs`, `files`, `changes`, `picker`, `worktree`, `new-menu`, `menu`, `agents`, `machine-add`) that `studio`, `auto-title`, and `prefix` depend on.
  - First launch generates your OS-specific default `~/.config/herdr-app/keys.json` (`Cmd` shortcuts on macOS vs `Ctrl+Shift` on Linux/Windows) so `restore.sh` can safely merge `Ctrl+B` without overwriting defaults.
  - On macOS, first launch also links `~/.local/bin/herdr-app` (ensure `~/.local/bin` is in your `PATH`).
- `hc` (`herdr-core`) is required for agent pinning (`hc label`) and remote machine switching (`hc machine ls`).

### 2. Font: `Iosevka Nerd Font Propo`
[`config/settings.json`](./config/settings.json) sets both `font` and `ui_font` to `Iosevka Nerd Font Propo`. Install it first (otherwise `restore.sh` will automatically skip writing `font`/`ui_font` to prevent broken rendering, and remind you to re-run after installing):

- **macOS (Homebrew):**
  ```bash
  brew install --cask font-iosevka-nerd-font
  ```
  *(Or pass `./scripts/restore.sh --install-font` on macOS to install it automatically.)*
- **Arch Linux:**
  ```bash
  sudo pacman -S ttf-iosevka-nerd
  ```
- **Debian / Ubuntu / other Linux:**
  ```bash
  mkdir -p ~/.local/share/fonts/IosevkaNerdFont
  curl -fLo /tmp/Iosevka.tar.xz https://github.com/ryanoasis/nerd-fonts/releases/latest/download/Iosevka.tar.xz
  tar -xf /tmp/Iosevka.tar.xz -C ~/.local/share/fonts/IosevkaNerdFont
  rm /tmp/Iosevka.tar.xz
  fc-cache -fv
  ```
- **Windows (Scoop):**
  ```powershell
  scoop bucket add nerd-fonts
  scoop install Iosevka-NF
  ```

### 3. CLI Tools
- **Git `>= 2.31`**: `studio` and `auto-title` run `git rev-parse --path-format=absolute` for project & worktree grouping (macOS Xcode CLT / Homebrew Git and modern Linux distros satisfy this; older Ubuntu 20.04 Git 2.25 does not).
- **Python 3 (`python3`)**: used by `scripts/install.sh` and `scripts/restore.sh` for lossless JSON deep-merging of `keys.json` and `settings.json`.
- **Bash**: scripts run natively on macOS/Linux; on Windows use Git Bash or WSL with `HERDR_APP_HOME` pointed at your Herdr config directory.

## Quick Restore on a New Machine

1. Install **Herdr App**, **Iosevka Nerd Font**, and **launch Herdr App once**.
2. Clone this repo and run the one-command restore script:

```bash
git clone https://github.com/levelio/herdr-plugins.git
cd herdr-plugins
./scripts/restore.sh
```

What `./scripts/restore.sh` does:
- Checks prerequisites (`Iosevka Nerd Font Propo`, `git >= 2.31`, Herdr first-run state, `herdr-app` / `hc`).
- Copies all custom layouts and mods (`studio`, `auto-title`, `prefix`) into `~/.config/herdr-app`.
- Merges package keybindings (`Ctrl+B` → `mod.open:prefix` in `global` & `terminal`, and `Cmd+P` → `studio-tabs.go-to` in `layout:studio`) into `~/.config/herdr-app/keys.json` without overwriting your OS defaults.
- Deep-merges [`config/settings.json`](./config/settings.json) into `~/.config/herdr-app/settings.json` while preserving machine-specific keys (`core`, `wsl`, `worktrees`). If `Iosevka Nerd Font Propo` is not installed yet, `font` and `ui_font` are safely omitted until you install the font and re-run.
- Switches the running Herdr window to the `studio` layout (or prints the switch command if Herdr isn't open).

Useful flags:
```bash
./scripts/restore.sh --install-font            # macOS: auto-install Iosevka Nerd Font via Homebrew if missing
./scripts/restore.sh --link                    # symlink packages for live editing
./scripts/restore.sh --no-settings             # install plugins + keys only
./scripts/restore.sh --no-keys                 # skip merging Ctrl+B into keys.json
./scripts/restore.sh --force-font              # write font/ui_font even if font detection fails
./scripts/restore.sh --layout main-auto-title  # switch to main-auto-title instead of studio
```

## Notes & Gotchas

- **`Ctrl+B` vs `tmux`:** `plugins/prefix/keys.json` binds `ctrl-b` in both `global` and `terminal` sections so it works even when a terminal pane is focused. If you use `tmux` inside Herdr with its default `Ctrl+B` prefix, pass `--no-keys` or rebind one of them.
- **`Cmd+P` in `studio`:** `plugins/studio/keys.json` binds `cmd-p` in a `layout:studio` section, so `Cmd+P` opens Studio's Go to… (tab rows titled like the tab bar) only while the `studio` layout shows; other layouts keep Herdr's picker. The binding names the macOS key only — on Linux or Windows, bind `studio-tabs.go-to` to the key Herdr's picker uses there. Pass `--no-keys` to keep Herdr's picker everywhere.
- **Machine-local state is intentionally not synced:**
  - `studio` pinned/added project folders (`shared.json` → `studio.projects`) contain local paths; on a new machine, open Spaces in your project directories or click `+ Add project` in the project switcher.
  - `herdr-anywhere` (`add-phone` mod + `cmd-shift-m`) is machine-specific; run `herdr-anywhere install-dialog` on the new machine if you pair a phone.
  - `settings.json` fields like `worktrees.directory`, `core`, and `wsl` are preserved untouched during deep-merge.

## Selective Install

Install individual packages into `~/.config/herdr-app`:

```bash
./scripts/install.sh studio
./scripts/install.sh studio     # also merges Cmd+P -> studio-tabs.go-to (layout:studio) into keys.json
./scripts/install.sh auto-title
./scripts/install.sh prefix     # also merges Ctrl+B into keys.json if it exists
```

Then switch layouts in Herdr (`Cmd/Ctrl+Shift+L` or `herdr-app do layout.switch --name studio`).

> **Using an AI coding agent?** Point your agent at [`plugins/studio/RECIPE.md`](./plugins/studio/RECIPE.md), [`plugins/auto-title/RECIPE.md`](./plugins/auto-title/RECIPE.md), or [`plugins/prefix/RECIPE.md`](./plugins/prefix/RECIPE.md).

## Development Workflow

This repository is structured as a Herdr monorepo: every package lives in its own folder under `plugins/` (`studio/`, `auto-title/`, `prefix/`, ...) as a self-contained Layout or Mod following the official `herdr-layout` / `herdr-mod` convention. Tooling stays at the top level:

```text
herdr-plugins/
├── plugins/          # one self-contained Layout or Mod per folder
│   ├── studio/       # Layout: layouts/ + mods/
│   ├── auto-title/   # Layout: layouts/ + mods/
│   └── prefix/       # Mod: mods/ + keys.json
├── config/           # personal settings.json, deep-merged by scripts/restore.sh
├── scripts/          # install.sh, restore.sh, check.sh
└── tests/            # unit tests, run by scripts/check.sh (node --test)
```

```bash
# Lint, check formatting, run the unit tests and validate every mod with herdr-app check
./scripts/check.sh

# Sync local edits into ~/.config/herdr-app (triggers Herdr live hot-reload)
./scripts/install.sh studio

# Or symlink for direct editing (test whether your OS watcher follows symlinks)
./scripts/install.sh --link studio
```

### Lint and Format

Mods stay plain JavaScript (Herdr only loads `main.js`), so ESLint checks code quality and Prettier handles formatting, line wrapping included. Both need Node `^20.19.0 || ^22.13.0 || >=24` and a one-time `npm install`:

```bash
npm install
npm run lint            # eslint .
npm run lint:fix        # eslint . --fix
npm run format          # prettier --write .
npm run format:check    # prettier --check .
```

- `./scripts/check.sh` runs `lint` and `format:check` before the unit tests.
- Prettier formats JavaScript only. Layouts, `mod.json`, `keys.json`, docs and the generated `gpui-kit.d.ts` are left alone; see `.prettierignore`.
- `eslint.config.js` declares the globals the Herdr runtime provides (`localStorage`, `console`, `fetch`, ...), so `no-undef` works without stub modules.

### Adding a New Mod or Layout

1. Create a new folder `plugins/<name>/`.
2. Add `plugins/<name>/mods/<name>/` (and `plugins/<name>/layouts/<name>.json` if it is a Layout, plus `plugins/<name>/keys.json` if it needs shortcut bindings).
3. Add `plugins/<name>/RECIPE.md`.
4. Run `npm run format`, then `./scripts/check.sh` (lint, formatting, unit tests and `herdr-app check`).

## License

[Apache-2.0](./LICENSE)
