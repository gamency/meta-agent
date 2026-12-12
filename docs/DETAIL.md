# meta-agent-shell — plugin details

## What it does

`meta-agent-shell` is the product shell (SPEC-05) built as a DSH client plugin. Segment 1 ships one page: **Workspace overview**, which renders a workspace's L3 documentation files read-only:

- **Stage progress** — parsed from `docs/state.md` (stage / status / breakpoint / evidence columns);
- **Recent decisions** — parsed from `docs/DECISIONS.md` (date / decision ID / decision / basis / source / affected docs; last 8 rows, newest first, with `recovered` vs `new` source coloring);
- **Recent runs** — parsed from `docs/memory/runs.md` (stage / run ID / agents / duration; last 6 rows, newest first).

All three files are read through the Client Remote `workspaceFiles.read` endpoint (`@deepseek-ai/dsh-api-workspace-files`), paged until EOF. The shell performs **zero write operations** — the read-only red line from SPEC-04.

## Usage

1. Build/install the bundle via `plugin_manager` `install_bundle` (local directory install links the checkout).
2. Select the page from the sidebar entry "Workspace 概览" (or "Workspace overview" in English); the main panel opens with the page.
3. The page defaults to the first listed session's workspace path; pick another session or type an absolute workspace path to read a different workspace's L3 files. Reads re-run whenever the session or path changes.

Data contract: the page expects the frozen table layouts from SPEC-05 §三 (state.md 4 columns, DECISIONS.md 6 columns, runs.md 7 columns). Files missing or without a table render an explicit empty/failed state rather than mock data.

## How it works

- `index.js` — Host half: registers a no-op effect (cleanup contract explicit); no writers, no timers.
- `client.js` — browser lazy factory (id `@local/meta-agent-shell`): registers the `main` keyed panel (`workspace-overview`) plus a `sidebar.panellist` entry, following the same mechanism as the shipped task/plugin-manager pages. Locale dictionaries register at runtime through `ctx.locale`; component styles use `--dsw-alias-*` theme tokens only.
- `src/pages/workspace-overview/index.js` — the page's readable source (parsers, paged reader, data hooks). The browser artifact is self-contained (the browser module table resolves only platform seeds such as `react`), so `client.js` carries the same component inline; keep the two in sync when the page evolves.
- All registrations live inside one `ctx.effect`; unloading the plugin disposes the panel and sidebar entries (no residue).

## Limitations

- Segment 1 is a single page; the welcome page (registry), dashboard, report, and environment pages are segment 2 (SPEC-05 §五).
- The registry (`~/.local/share/dsh/workspaces.jsonl`) is not read by this page; it is the welcome page's data source in segment 2.
- Reads are pull-based (on session/path change); live updates via session events are a later segment.
- Slot choice: the page is a global `main` keyed panel, not a decoration slot — decoration slots (e.g. `conversation.composer.dock`) allocate no page space; per practices.md, a page registers as a panel. The `sessions` provider is used only to list session identity/cwd for the read scope; absolute workspace paths are read through the session-less absolute scope where the Host supports it, otherwise the selected session's workspace root applies.
