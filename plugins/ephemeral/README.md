# Ephemeral Chats

Burner / temporary sessions for Pi Roam. Temporary chats **auto-archive**, then are **permanently deleted 10 days
later**. Their “Temporary” badge counts down to archival.

Set **Archive after** in **Global Settings → Things → Ephemeral Chats**. Enter a whole number and choose
**Hours**, **Days**, or **Weeks**, then save. The default is **1 day**. Changing it affects newly marked chats only,
whether you use the composer ghost, the start screen, or **New temporary chat** in the rail. Existing timers keep
their original deadlines. The sweep runs hourly, so actual archival may occur on the next sweep after the deadline.

## How it works

- **`ephemeral.board`** — one seeded thing in Pi. A tick granted to agents makes every session hold it, so the plugin's
  tools appear in every session. Its methods are the only way a session's worker reaches the plugin's store (served on
  the server).
- **`ephemeral.tag`** — a per-session thing the `mark` tool makes in a session. It carries the lifetime and start time
  the banner reads. Removing it (unmark, or the session's deletion) clears it.
- **Store** — one row per ephemeral session (`session`, `parent`, `tag`, `ttlMs`, `createdAt`, `archivedAt`, `state`).
  This is the sweep's index; it outlives the session's archival, so the delete phase can still find archived burners.

## Agent tools

All appear in every session behind code mode (`api("ephemeral__board")`):

- `ephemeral__board__mark({})` — mark this chat using the saved default. Pass `days: 1`, `3`, or `7` to override it.
- `ephemeral__board__unmark({})` — remove the mark.
- `ephemeral__board__status({})` — whether this chat is ephemeral and when it archives / deletes.
- `ephemeral__board__sweep({})` — archive every chat past its lifetime; delete every chat archived 10+ days ago. It runs
  as its caller, so the caller needs Move on those sessions' parents.

## The sweep

The plugin runs the sweep on the Pi server at startup and hourly while loaded. It starts **no chat sessions and makes no model calls**. It acts with the Pi owner's normal Move permissions and only processes marked chat workspaces. Permanent deletion checks that the chat is still archived and has been in its current archive for at least 10 days.

Upgrading from 0.4.0 or earlier: turn off the old **Sweep ephemeral chats** routine in Routines. The plugin no longer needs it. The `sweep` agent tool remains available for explicit manual use but is never called by the clock.

## Develop

Needs Node 26+.

```sh
npm install --ignore-scripts
npm run format
npm run check   # tsc + biome + pi-roam plugin check
npm test        # sweep timing, server cleanup, and store migration
PI_ROAM_BROWSER_TESTS=1 npm run test:page  # settings on a 390 × 844 Chromium viewport
```
