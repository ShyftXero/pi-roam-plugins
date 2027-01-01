# Changelog

## [0.6.0]

- See when a temporary chat is expected to archive directly beneath its composer, including on phones. See the next server sweep in Ephemeral Chats settings.
- New default marks archive after one hour without a new message or completed reply. Active replies defer archival; opening a chat doesn’t extend its timer. Saved delay settings and existing fixed timers are preserved.
- The zero-model server sweep now runs every minute, not hourly. Deletion remains 10 days after archival.

## [0.5.0]

- The hourly sweep now runs inside the Pi server: no routine, chat session, or model call. Turn off the old **Sweep ephemeral chats** routine after upgrading.
- A sweep verifies a chat is still archived and has been archived for at least 10 days before deleting it. Existing timers and archive delays are unchanged.

## [0.4.0]

- **Global Settings → Things → Ephemeral Chats** lets you set a default archive delay as a number of hours, days, or weeks.
- New temporary marks use that default; existing chat deadlines and deletion 10 days after archival do not change.

## [0.3.0]

- Start a burner from the rail: a ghost **"New temporary chat"** action directly under **+ New** (arms the intent and
  opens the new-chat screen; the first message makes the session and it marks itself).
- The composer toggle now works on the **start screen** too: it records a short-lived "next chat is temporary" intent
  that the new session applies on load (90s window, only an untagged session, once).

## [0.2.0]

- One-tap **temporary-chat toggle in the composer** (beside Send): turns the current chat ephemeral (1-day lifetime) or
  clears it, for people — no agent tool needed.
- Marking now rides the tag's own lifecycle: making an `ephemeral.tag` writes the sweep index and removing it clears it,
  so the agent tools and the composer toggle mark a session the same way.
- `mark` now replaces an existing mark instead of stacking a second tag.

## [0.1.0]

- Ephemeral / burner chats: `mark`, `unmark`, `status`, `sweep` agent tools in every session (delivered by the seeded
  `ephemeral.board`).
- Chosen lifetime of 1, 3, or 7 days; auto-archive at the lifetime; permanent delete 10 days after archival.
- Per-session `ephemeral.tag` and a "Temporary" header banner that visibly ages toward its archive time.
- Store index of ephemeral sessions that outlives archival (so archived burners are still deleted on time).
- Hourly sweep via a Routines routine; sweep timing unit-tested.
