# Ephemeral Chats

Temporary chats **auto-archive**, then are **permanently deleted 10 days later**. The badge below the composer shows when
that chat is expected to archive. It waits for any ongoing reply. **Global Settings → Things → Ephemeral Chats** also
shows a countdown to the next sweep.

New temporary marks use **1 hour of inactivity** by default. A new message or completed reply resets the timer;
opening or reading the chat does not. If the chat hasn’t had a message since being marked, it counts from the mark.
To use a different delay, set **Archive after** in Ephemeral Chats settings (hours, days, or weeks). Saved settings
are kept on upgrade and changes apply to new marks only. Pre-upgrade marks and explicit `days` overrides keep fixed
deadlines. The server checks each minute, so archival is usually within a minute of the eligibility deadline.

## How it works

- **`ephemeral.board`** — one seeded thing in Pi. A tick granted to agents makes every session hold it, so the plugin's
  tools appear in every session. Its methods are the only way a session's worker reaches the plugin's store (served on
  the server).
- **`ephemeral.tag`** — a per-session thing the `mark` tool makes in a session. It carries the lifetime and start time
  the banner reads from the index. Removing it (unmark, or the session's deletion) clears it.
- **Store** — one row per ephemeral session (`session`, `parent`, `tag`, `ttlMs`, `createdAt`, `idle`, `archivedAt`, `state`).
  This is the sweep's index; it outlives the session's archival, so the delete phase can still find archived burners.

## Agent tools

All appear in every session behind code mode (`api("ephemeral__board")`):

- `ephemeral__board__mark({})` — mark this chat using the saved inactivity delay. Pass `days: 1`, `3`, or `7` for a fixed timer.
- `ephemeral__board__unmark({})` — remove the mark.
- `ephemeral__board__status({})` — whether this chat is ephemeral, its eligibility deadline, expected archive time, and next sweep.
- `ephemeral__board__sweep({})` — archive every chat past its lifetime; delete every chat archived 10+ days ago. It runs
  as its caller, so the caller needs Move on those sessions' parents.

## The sweep

The plugin runs the sweep on the Pi server on each minute boundary while loaded. It starts **no chat sessions and makes no model calls**. It acts with the Pi owner's normal Move permissions and only processes marked chat workspaces. Permanent deletion checks that the chat is still archived and has been in its current archive for at least 10 days.

Upgrading from 0.4.0 or earlier: turn off the old **Sweep ephemeral chats** routine in Routines. The plugin no longer needs it. The `sweep` agent tool remains available for explicit manual use but is never called by the clock.

## Develop

Needs Node 26+.

```sh
npm install --ignore-scripts
npm run format
npm run check   # tsc + biome + pi-roam plugin check
npm test        # sweep timing, server cleanup, and store migration
PI_ROAM_BROWSER_TESTS=1 npm run test:page  # countdown and settings on a 390 × 844 Chromium viewport
```
