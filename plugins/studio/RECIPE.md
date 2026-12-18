# Herdr Studio

A multi-project terminal workspace layout for Herdr with a T3 Code–inspired project switcher, Git worktree grouping, last-space memory per project, and a smart cross-project active Agents inbox with one-click return back to your home project.

![Herdr Studio](preview.png)

## What you see

- **Left sidebar (`280px` default, `44px–480px`):**
  - **Top bar (`46px`):** In fullscreen (or non-macOS), holds the `30px` full-width project switcher (`All projects` or `[2-letter badge] <project-name> ⌄`), a `30×30` New Worktree button (`git-branch`), and a `30×30` New Space button (`compose`), aligned flush on the `8px` grid with the tab strip on the right. In macOS windowed mode, leaves room for traffic lights and moves the toolbar immediately beneath them. Optional sidebar toggle button via `Settings > Look`.
  - **Spaces pane (weight `1.15`):**
    - Under **All projects**, renders compact single-line rows (`31px` top-level, `29px` linked worktrees indented `20px`) with rounded color dots (`9×9`), subtle dim branch/ahead/behind text on the right, and a `2.5px` left accent bar on the active space.
    - Under a **single project**, drops worktree indentation and switches to flush-left 2-line cards (title + icon + status on line 1; full branch / `main repo` and `↑`/`↓` on line 2; bordered `selected` card + left accent bar when active).
  - **Agents pane (weight `0.85`):** Heading with total count, colored `N needs you` / `N unread` summaries, an optional **Back to `<home project>`** return bar after jumping to a cross-project agent, and priority-sorted sections (`Pinned`, `Needs you`, `Done`, `Working`, and collapsed `Idle`). Cross-project rows expand to 2 lines showing a color dot + project name on line 2.
  - **Footer (`34px`):** Machine switcher (`This computer` / remote hosts) and Settings button with update indicator dot.
- **Right work area:**
  - **Tab bar (`46px`):** Floating `30px` pill tabs (`rounded(8)`) aligned flush-left with the terminal card when `Pane gaps` is `4`/`8`/`12`, or curved-foot attached sheet tabs when `Pane gaps` is `Off`. Includes OSC 7501 `report.msg` live title fallback for agents whose OSC title stays generic, plus optional `Files` / `Changes` panel toggles.
  - **Go to… (`Cmd+P`):** Drops from the top of the window like Herdr's own picker, but every tab row carries the title the tab bar shows (agent topic, `folder › branch`, program) instead of Herdr's `1`, `2`, `3`. Spaces with something going on come first (blocked before the rest), quiet spaces fold into one `earlier` row, and `new tab` / `new space` / `new space on <machine>` close the list.
  - **Main sheet:** `12px` rounded terminal cards (`4px` gap by default) with `sheet-pane` headers and collapsible `Files` / `Changes` stack panel.

## How it behaves

- **Agent statuses:**
  - `blocked` (**Needs you**): Warm bordered badge, sorted to the top across all projects.
  - `done` (**Done / unread**): Solid green dot, sorted above `Working` across all projects; turns `idle` as soon as you focus it.
  - `working` (**Working**): Native spinning ring icon + elapsed duration, visible across all projects.
  - `idle` (**Idle**): Hollow muted ring, collapsed by default and scoped to the active project in `Smart` mode.
- **Project switcher popup:**
  - Clicking the top project switcher toggles the popup open and closed; right-clicking resets to **All projects**.
  - Auto-sizes vertically to exact project list height up to available window height, scrolling cleanly without a visible scrollbar when overflowing.
  - Keyboard navigation: type to filter, `↑`/`↓` to move, `Enter` to select, `Esc` to close.
  - **Add project** opens the native folder picker (`pickFolder`), detects Git common-dir so main checkouts and all worktrees share one project key, and persists in `shared("studio.projects")`.
  - Hovering a project row reveals **Pin** (left of the right-aligned space count column) and **Remove** (`×`) for manually-added projects with `0` open spaces.
  - **Order:** pinned first, then most recently used. Projects with no usage stamp yet sit below those in alphabetical order. Usage is stamped in `shared("studio.lastProjectAt")` whenever the active Space lands in a project, and when a project is picked in the switcher, jumped to from the Agents inbox, or returned to.
- **Last-space memory:** Switching between projects automatically restores the last active space (including worktrees) you were working in for each project, persisted in `shared("studio.lastSpaceByProject")`.
- **Cross-project jump & return loop:** Clicking an agent belonging to another project switches the project filter to that project, focuses its pane, and records your home project & pane in `shared("studio.returnTo")`. Consecutive jumps (`A → B → C`) preserve `A` as the return anchor. Click the **Back to `A`** bar (or run `Return to previous project` / `studio-side.return-back`) to restore both project filter and exact pane.
- **Layout options (`Settings > Look`):** `Pane gaps` (`Off`/`4`/`8`/`12`), `Show Files button`, `Sidebar toggle button`, `Sidebar button` (`Fold to rail`/`Hide`), `Space marks` (`Color`/`Letter`), `Agents scope` (`Smart`/`Active project`/`All projects`), and `Helpers` (`Show`/`Folded`).
- **Go to… (`Cmd+P`):** [`keys.json`](./keys.json) binds `layout:studio` → `studio-tabs.go-to`, so it replaces Herdr's picker (`mod.open:picker`, the `global` binding) only while the `studio` layout shows; other layouts keep Herdr's. The tab bar copy of `studio-tabs` listens for `go-to` with `nextCommand()`, opens the overlay centered like Herdr's picker (`640px` wide, `40px` below the top, sized to its rows), and closes it when the command arrives again. Keyboard: type to filter by title, space name, tab name or agent; `↑`/`↓` move, `Enter` jumps, `Ctrl+D` closes the selected tab, `Esc` leaves. It opens on the current tab, and tabs that resolved to the same title show their position to stay told apart.

## Built from

- **Layout:** `layouts/studio.json` (+ `layouts/studio.svg`)
  - Root `row` (`titlebar: "none"`, `traffic_lights: [12, 16]`, `background: "chrome"`, `terminal_padding: [8, 18]`)
  - `sidebar` (`column`, `280px`): `sidebar-top` (`studio-side`, `{ part: "top" }`), `sidebar-lists` (`spaces` weight `1.15` + `agents` weight `0.85`), `sidebar-footer` (`studio-side`, `{ part: "foot" }`)
  - `work` (`column`): `tabs` (`studio-tabs`, `46px`), `work-body` (`sheet-left-margin`, `sheet` containing `main` tab block with `sheet-pane` header and collapsible `panel` stack for `files` / `changes`, `sheet-right-margin`), `work-bottom` (`8px`)
- **Custom mods:**
  - `mods/studio-side/` (`main.js`, `projects.js`, `projectOrder.js`, `spaces.js`, `agents.js`, `menus.js`, `sidebar.js`, `icons/{folder,folder-plus,compose}.svg`)
  - `mods/studio-tabs/` (`main.js`, `sidebar.js`, `title.js`, `goTo.js`, `goToRows.js`, `foot-{left,right}.svg`)
- **Keybinding:** `keys.json` (`layout:studio` → `{"cmd-p": "studio-tabs.go-to"}`), merged into `~/.config/herdr-app/keys.json` by `scripts/install.sh`. It names the macOS key only: on Linux or Windows bind `studio-tabs.go-to` to whatever key opens Herdr's picker there.
- **Shipped mods & assets reused:** `sheet-pane`, `worktree`, `new-menu`, `menu`, `agents` (sort menu), `machine-add`, `files`, `changes`, and icons under `mods/workspace-chrome/`, `mods/pane/`, `mods/tabs/`, `mods/files/`, `mods/changes/`.
- **Herdr APIs & commands:** `spaces()`, `panes()`, `agents()`, `terminals()`, `focused()`, `machines()`, `layout()`, `layoutOptions()`, `theme()`, `settings()`, `updates()`, `window()`, `shared()`/`setShared()`, `openOverlay()`/`closeOverlay()`, `pickFolder()`, `watchFolder()`, `exec("git", ...)`, `hc(["machine", "ls", "--json"])`, `hc(["label", ...])`, `nextCommand()`, `setAgentOrder()`, plus commands `space.new`, `space.select`, `space.move`, `space.rename`, `space.close`, `tab.select`, `tab.move`, `tab.rename`, `tab.close`, `tab.new`, `tab.next`, `tab.prev`, `pane.focus`, `layout.show`, `layout.hide`, `layout.resize`, `layout.select`, `app.settings`, `mod.open`, `window.minimize`, `window.maximize`, `window.close`.
- **Shared state keys:** `studio.projectFilter`, `studio.projects`, `studio.spaceProject`, `studio.lastSpaceByProject`, `studio.lastProjectAt`, `studio.returnTo`, `studio.picker`, `studio.goTo`, `studio.winH`, plus Herdr's `space.colors`, `agents.sort`, `workspace.panels`, and `sidebar.width`.

## Watch out

- `SpaceList.ordered()` must always run on the full unfiltered `spaces()` array before applying `studio.projectFilter`; filtering beforehand would pass shifted indices to `space.move`.
- Project switcher toggle uses `shared("studio.picker")` together with `on_mouse_down_out` on `#studio-project-picker` because Herdr's popup backdrop dismisses on `mouse_down` before `on_click` reaches the trigger button.
- Remote spaces rely on `git` being available on the remote machine for worktree grouping; non-Git folders fall back to `[machine, folder]` grouping.
- On macOS, `preview.png` is not committed with personal workspaces—capture your own clean demo screenshot with `herdr-app shot plugins/studio/preview.png` before publishing.
- `studio-tabs` picks one of three shapes in `init()`: the tab bar, the hidden-tabs menu (`props().hidden`) and the Go to… overlay (`props().menu === "goto"`). `props()` is `null` under `herdr-app check`, so read it as `props()?.…`; and only the tab bar copy may start the `nextCommand()` loop (behind `!checking()`), or the check strands script tasks.
- Go to… toggles through `shared("studio.goTo")`: the overlay's `close()` hook clears its id, so close it with `closeOverlay` (or let Herdr) rather than dropping the id. `herdr-app do studio-tabs.go-to` opens the same overlay from a script, which is how to check it without pressing the key.

## Done when

- `npm run lint` and `npm run format:check` pass from the repository root.
- `herdr-app check plugins/studio/mods/studio-side` and `herdr-app check plugins/studio/mods/studio-tabs` both pass with exit code `0`.
- `herdr-app do layout.switch --name studio` succeeds and `herdr-app status` reports `"layout": "studio"` and `"errors": []`.
- Clicking the top project switcher toggles the picker popup open and closed; selecting a project filters Spaces into flush-left 2-line cards and restores the last active space for that project.
- The project picker lists pinned projects first and otherwise the most recently used project on top: picking a project (or switching to a Space in another project, then reopening the picker) moves it above the other unpinned projects.
- Clicking a `Working` / `Done` / `Needs you` agent from another project switches to that project, focuses its pane, and displays the `Back to <project>` bar that returns both project filter and exact pane on click.
- With the `studio` layout showing, `Cmd+P` opens Studio's Go to… with tab rows titled like the tab bar (not `1`, `2`, `3`), starting on the current tab; pressing it again closes it, and in another layout `Cmd+P` still opens Herdr's picker.
