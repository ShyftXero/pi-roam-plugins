// The ephemeral-chats tools on a session's worker. They are declared on the seeded board kind, which every session's
// agent holds, so these appear in every session behind code mode (installed as `ephemeral__board__<verb>`).
//
//   - mark:   makes this chat a burner with the configured lifetime.
//   - unmark: takes the mark off.
//   - status: when this chat will archive and be deleted.
//   - sweep:  archives every ephemeral chat past its lifetime, and deletes those archived 10+ days ago. The sweep runs
//             as its caller. The server sweep runs separately and does not call this tool.
//
// The plugin's store is served on the server; a worker reaches it only through the board's methods (`theBoard`). The
// harness work (making the tag, removing it, archiving and removing sessions) is done here with the session's `here`
// and the things layer's `Workspace`.
import {
	arr,
	bool,
	type Ctx,
	defineFacet,
	forbidden,
	idOf,
	int,
	num,
	obj,
	opt,
	type PiRoamPrincipal,
	str,
	ThingsList,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	makeAsAgents,
	type SessionObjects,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Board, Tag, type TagId } from "./contract.ts";
import { DAY, expectedArchiveAt, nextSweepAt } from "./lifetime.ts";
import { processSweep } from "./sweep.ts";
import { archivesAt, DELETE_AFTER_DAYS, deletesAt, isWorking, LIFETIMES } from "./sweep-plan.ts";

export default defineFacet((_host, self) => {
	thingTools(self, Board, {
		description:
			"Ephemeral chats: mark the session you are in as a burner that auto-archives after the configured idle period (or an explicit fixed lifetime) " +
			"and is permanently deleted 10 days after it archives.",
		tools: ({ here }) => [mark(here), unmark(here), status(here), sweep(here)],
	});
});

/** The seeded board, opened for this call with the agent's `use` tick, which gives its methods. */
async function theBoard(here: SessionObjects["here"], ctx: Ctx<PiRoamPrincipal>) {
	const { list } = await ctx.get(ThingsList, { workspace: here.info.value.workspace, kind: Board.name, from: "" });
	const listed = await list.watch(ctx);
	const row = listed.value.rows.findLast((each) => !each.hidden);
	await listed.stop();
	const id = row === undefined ? undefined : idOf(Board, row);
	if (id === undefined) throw forbidden("ephemeral: the Ephemeral Chats board isn't reachable here");
	return getThingWith(Board, id, "use", ctx);
}

/** The ids of the ephemeral tags living in the session (usually zero or one). */
async function tagIdsIn(here: SessionObjects["here"], ctx: Ctx<PiRoamPrincipal>): Promise<TagId[]> {
	const { list } = await ctx.get(ThingsList, { workspace: here.info.value.workspace, kind: Tag.name, from: "" });
	const listed = await list.watch(ctx);
	const ids = listed.value.rows.map((row) => idOf(Tag, row)).filter((id): id is TagId => id !== undefined);
	await listed.stop();
	return ids;
}

/** Removes every ephemeral tag in the session (its `deleted` clears the store); answers how many. */
async function removeTags(here: SessionObjects["here"], ctx: Ctx<PiRoamPrincipal>): Promise<number> {
	const ids = await tagIdsIn(here, ctx);
	if (ids.length === 0) return 0;
	const mover = withTicks(here, "move");
	if (mover === undefined) return 0;
	let removed = 0;
	for (const id of ids) {
		try {
			await mover.removeThing({ thing: id }, ctx);
			removed++;
		} catch {
			// Already gone; nothing to do.
		}
	}
	return removed;
}

/** ephemeral__board__mark: makes this chat a burner. */
function mark(here: SessionObjects["here"]) {
	return defineTool({
		name: "mark",
		description:
			"Marks this chat temporary using the inactivity delay from Settings, or a fixed `days` override (1, 3 or 7). " +
			"Call again to reset the lifetime. Answers `{ session, ttlMs, days, createdAt, archivesAt, deletesAt }` " +
			"(timestamps are epoch ms, and deletesAt is an estimate until the sweep archives the chat).",
		parameters: obj({ days: opt(int({ min: 1, max: 7 })) }),
		structuredOutputSchema: obj({
			session: str<WorkspaceId>(),
			days: num(),
			ttlMs: int(),
			createdAt: int(),
			archivesAt: int(),
			deletesAt: int(),
		}),
		execute: async ({ days }, _api, context) => {
			if (days !== undefined && !LIFETIMES.includes(days)) throw forbidden("ephemeral: days must be 1, 3, or 7");
			return answered(
				await chord(async (ctx) => {
					const info = here.info.value;
					const session = info.workspace;
					if (info.parent === null) throw forbidden("ephemeral: this place has no parent to archive it into");
					// Replace any existing mark, then make a fresh tag; its `making` writes the sweep-index row.
					await removeTags(here, ctx);
					const board = await theBoard(here, ctx);
					await makeAsAgents(
						here,
						undefined,
						Tag,
						{ name: "Temporary chat", input: days === undefined ? {} : { ttlDays: days } },
						ctx,
					);
					const row = await board.rowOf({ session }, ctx);
					if (row === null) throw forbidden("ephemeral: the new mark could not be read");
					const due = archivesAt(row);
					return {
						session,
						days: row.ttlMs / DAY,
						ttlMs: row.ttlMs,
						createdAt: row.createdAt,
						archivesAt: due,
						deletesAt: due + DELETE_AFTER_DAYS * DAY,
					};
				}, context),
			);
		},
	});
}

/** ephemeral__board__unmark: takes the ephemeral mark off this chat. */
function unmark(here: SessionObjects["here"]) {
	return defineTool({
		name: "unmark",
		description:
			"Removes the ephemeral mark from the chat you are in, so it is no longer auto-archived or deleted. " +
			"Answers `{ unmarked }` (false when it was not ephemeral).",
		parameters: obj({}),
		structuredOutputSchema: obj({ unmarked: bool() }),
		execute: async (_args, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const removed = await removeTags(here, ctx);
					return { unmarked: removed > 0 };
				}, context),
			),
	});
}

/** ephemeral__board__status: tells whether this chat is ephemeral and its schedule. */
function status(here: SessionObjects["here"]) {
	return defineTool({
		name: "status",
		description:
			"Tells whether this chat is ephemeral and its schedule (epoch ms). `archivesAt` is the eligibility deadline, " +
			"`expectedArchiveAt` is the estimated sweep time (0 when busy or not scheduled), and `nextSweepAt` is the next server sweep. " +
			"`idle` tells whether messages and completed replies reset the deadline.",
		parameters: obj({}),
		structuredOutputSchema: obj({
			ephemeral: bool(),
			days: num(),
			ttlMs: int(),
			createdAt: int(),
			archivesAt: int(),
			expectedArchiveAt: int(),
			nextSweepAt: int(),
			idle: bool(),
			archivedAt: int(),
			deletesAt: int(),
			state: str(),
		}),
		execute: async (_args, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const session = here.info.value.workspace;
					const board = await theBoard(here, ctx);
					const row = await board.rowOf({ session }, ctx);
					const now = Date.now();
					const next = nextSweepAt(now);
					if (row === null) {
						return {
							ephemeral: false,
							days: 0,
							ttlMs: 0,
							createdAt: 0,
							archivesAt: 0,
							expectedArchiveAt: 0,
							nextSweepAt: next,
							idle: false,
							archivedAt: 0,
							deletesAt: 0,
							state: "",
						};
					}
					const activity = row.state === "active" ? await here.activity?.watch(ctx) : undefined;
					let due: number;
					let expected = 0;
					try {
						due = archivesAt(row, activity?.value.touchedAt);
						if (activity !== undefined && !isWorking(activity.value)) expected = expectedArchiveAt(due, now);
					} finally {
						await activity?.stop();
					}
					return {
						ephemeral: true,
						days: row.ttlMs / DAY,
						ttlMs: row.ttlMs,
						createdAt: row.createdAt,
						archivesAt: due,
						expectedArchiveAt: expected,
						nextSweepAt: next,
						idle: row.idle,
						archivedAt: row.archivedAt,
						deletesAt: deletesAt(row),
						state: row.state,
					};
				}, context),
			),
	});
}

/** ephemeral__board__sweep: processes every ephemeral chat. */
function sweep(here: SessionObjects["here"]) {
	return defineTool({
		name: "sweep",
		description:
			"Processes every ephemeral chat: archives those past their lifetime, and permanently deletes those that " +
			"archived 10 or more days ago. Runs as you, so you need the rights to archive and remove those sessions " +
			"(the scheduled server sweep does not call this tool). Answers `{ archived, deleted, active, skipped, now }`.",
		parameters: obj({}),
		structuredOutputSchema: obj({
			archived: arr(str<WorkspaceId>()),
			deleted: arr(str<WorkspaceId>()),
			active: int(),
			skipped: arr(str<WorkspaceId>()),
			now: int(),
		}),
		execute: async (_args, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const board = await theBoard(here, ctx);
					return processSweep(board, ctx);
				}, context),
			),
	});
}
