// The ephemeral-chats kinds (data only; every facet imports this).
//
// Two kinds:
//   - `ephemeral.tag`: a per-session thing the `mark` tool makes in a session. It carries the chosen lifetime and when
//     it started, and the temporary-chat banner reads it. Removing it (unmark, or the session's deletion) clears it.
//   - `ephemeral.board`: one seeded thing in Pi. A tick granted to agents (`use`) makes every session's agent hold it,
//     so `thingTools` offers the plugin's tools in every session (the mechanism routines' "Routines" uses). Its methods
//     are the only way a session's worker reaches the plugin's store, which is served on the server; the tools call
//     them. The board also exposes the default archive delay.
import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	nul,
	obj,
	opt,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ArchiveDelay } from "./lifetime.ts";
import { messages } from "./messages.ts";
import { ephemeralPlugin } from "./plugin.ts";

/** The tag kind's one view (the temporary-chat face). */
export const TagView = ephemeralPlugin.view("tag");

/**
 * A per-session tag: the temporary mark read by the countdown. The sweep index outlives archival.
 */
const TagV1 = ephemeralPlugin.thing("tag", {
	version: 1,
	make: { atLeast: editor },
	state: { ttlDays: int(), createdAt: int() },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["ttlDays", "createdAt"], atLeast: viewer },
	},
	input: obj({ ttlDays: int({ min: 1, max: 7 }), createdAt: int({ min: 0 }) }),
});

const TagV2 = TagV1.evolve(
	(e) => e.addState("ttlMs", int()).changeTick("read", { gives: ["ttlDays", "ttlMs", "createdAt"] }),
	{ input: obj({ ttlDays: opt(int({ min: 1, max: 7 })), createdAt: opt(int({ min: 0 })) }) },
);

export const Tag = TagV2.evolve((e) =>
	e
		.addState("idle", bool())
		.addState("archivedAt", int())
		.changeTick("read", { gives: ["ttlDays", "ttlMs", "createdAt", "idle", "archivedAt"] }),
);

/** A tag's id. */
export type TagId = IdOf<typeof Tag>;
export const TagId = str<TagId>();

/** A session's ephemeral record, as the sweep reads it (the store's one row per session). */
const sessionFields = {
	/** The ephemeral session's workspace id. */
	session: WorkspaceId,
	/** The workspace it lives in (where it is archived and removed from). */
	parent: WorkspaceId,
	/** The tag thing in the session. */
	tag: TagId,
	/** When it was marked (epoch ms). */
	createdAt: int(),
	/** When it was archived (epoch ms); 0 while still active. */
	archivedAt: int(),
	/** "active" (still open) or "archived" (awaiting deletion). */
	state: str(),
};
export const SessionRow = obj({ ...sessionFields, ttlMs: int(), idle: bool() });

/**
 * The seeded board: one in Pi, fixed there. A session's agent holds it (the `use` tick, granted to
 * agents at Viewer), which is what makes the plugin's tools appear in every session and lets the worker reach the store
 * through these methods.
 */
// A new wire base for rowOf/allRows: the row includes whether the timer follows inactivity.
// Both callers (worker and web) ship with this plugin; the seeded thing keeps its name and role data.
export const Board = ephemeralPlugin.thing("board", {
	version: 3,
	state: { archiveDelay: ArchiveDelay },
	methods: {
		setArchiveDelay: method(ArchiveDelay),
		/** Records a session's archival. */
		archiveSession: method(obj({ session: WorkspaceId, archivedAt: int() })),
		/** Removes a session's row. Safe to repeat. */
		clearSession: method(obj({ session: WorkspaceId })),
		/** Removes a tag's row. Safe to repeat. */
		clearTag: method(obj({ tag: TagId })),
		/** The record of one session, or null when it is not ephemeral. */
		rowOf: method(obj({ session: WorkspaceId }), union([SessionRow, nul()])),
		/** Every ephemeral session's record (the sweep reads them all). */
		allRows: method(obj({}), arr(SessionRow)),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["archiveDelay"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read", "setArchiveDelay"], atLeast: editor, for: "people" },
		use: {
			label: messages.message("tickUse"),
			gives: ["read", "archiveSession", "clearSession", "clearTag", "rowOf", "allRows"],
			atLeast: viewer,
			for: "agents",
		},
	},
	seed: { name: "Ephemeral Chats", input: {} },
});
