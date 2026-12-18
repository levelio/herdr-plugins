# herdr-plugins

A collection of custom **Layouts** and **Mods** for [Herdr](https://herdr.dev) — the GPU-accelerated terminal workspace for AI coding agents.

## Included

| Package | Type | Description |
|---|---|---|
| [`studio/`](./studio) | Layout | **Herdr Studio** — Project-scoped Spaces with Git worktree grouping, T3 Code–style project switcher, smart cross-project active Agents inbox with one-click Return anchor, and floating rounded tabs. |

## Quick Install

Install a package (or all packages) into `~/.config/herdr-app`:

```bash
git clone https://github.com/levelio/herdr-plugins.git
cd herdr-plugins
./scripts/install.sh studio
```

Then switch to the layout in Herdr (`Ctrl+Shift+L` or `herdr-app do layout.switch --name studio`).

> **Using an AI coding agent?** Point your agent at [`studio/RECIPE.md`](./studio/RECIPE.md) or paste the GitHub folder URL into your agent inside `~/.config/herdr-app`.

## Development Workflow

This repository is structured as a Herdr monorepo: each top-level folder (`studio/`, `<future-mod>/`, ...) is a self-contained Layout or Mod following the official `herdr-layout` / `herdr-mod` convention.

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
2. Add `mods/<name>/` (and `layouts/<name>.json` if it is a Layout).
3. Add `<name>/RECIPE.md` and `<name>/preview.png`.
4. Run `./scripts/check.sh` to verify all mods load cleanly.

## License

[Apache-2.0](./LICENSE)
