// The ephemeral-chats kinds on the server: the store, the board (whose methods wrap the store so a session's worker can
// reach it), and the per-session tag the countdown reads. The things layer admits callers by the kinds'
// ticks; nothing here checks a caller.
import { defineFacet, forbidden, Workspace } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Board, Tag } from "./contract.ts";
import { DAY, DEFAULT_DELAY, delayMs } from "./lifetime.ts";
import { EphemeralStore, serveStore } from "./store.ts";
import { serveSweepClock } from "./sweep-clock.ts";

export default ephemeralServer();

/** The test clock can tick faster without affecting the production cadence. */
export function ephemeralServer(interval?: number) {
	return defineFacet((host) => {
		serveStore(host);
		serveSweepClock(host, interval);

		// The settings face reads the saved default; the worker uses the board for sweep-index operations.
		thingServer(host, Board, {
			implement: ({ self }) => {
				const store = self.get(EphemeralStore, {});
				const read = () => self.liveQuery(store.archiveDelay.current, {}, { first: 1 });
				let watched: ReturnType<typeof read> | undefined;
				return {
					archiveDelay: () => {
						watched ??= read();
						return self.derive([watched], ([{ rows }]) => rows[0] ?? DEFAULT_DELAY);
					},
					setArchiveDelay: (delay, ctx) => store.setArchiveDelay(delay, ctx),
					archiveSession: (args, ctx) => store.archiveSession(args, ctx),
					clearSession: (args, ctx) => store.clearSession(args, ctx),
					clearTag: (args, ctx) => store.clearTag(args, ctx),
					rowOf: (args, ctx) => store.rowOf(args, ctx),
					allRows: (_args, ctx) => store.sessions({}, ctx),
				};
			},
		});

		thingServer(host, Tag, {
			accepts: { 1: {}, 2: {} },
			implement: ({ thing, self }) => {
				const store = self.get(EphemeralStore, {});
				const read = () => self.liveQuery(store.tag.one, { tag: thing }, { first: 1 });
				let row: ReturnType<typeof read> | undefined;
				const theRow = () => {
					row ??= read();
					return row;
				};
				return {
					ttlDays: () => self.derive([theRow()], ([{ rows }]) => Math.ceil((rows[0]?.ttlMs ?? 0) / DAY)),
					ttlMs: () => self.derive([theRow()], ([{ rows }]) => rows[0]?.ttlMs ?? 0),
					createdAt: () => self.derive([theRow()], ([{ rows }]) => rows[0]?.createdAt ?? 0),
					idle: () => self.derive([theRow()], ([{ rows }]) => rows[0]?.idle ?? false),
					archivedAt: () => self.derive([theRow()], ([{ rows }]) => rows[0]?.archivedAt ?? 0),
				};
			},
			/**
			 * The tag's values and the session's sweep-index row, set before the commit from the make's input and the
			 * workspace it is made in. Because this runs however the tag is made — an agent's `mark` tool or a person's
			 * composer toggle — both routes mark the session the same way.
			 */
			making: async ({ thing, workspace, input }, ctx) => {
				const store = await ctx.get(EphemeralStore, {});
				try {
					const ttlMs =
						input.ttlDays === undefined ? delayMs(await store.getArchiveDelay({}, ctx)) : input.ttlDays * DAY;
					const createdAt = input.createdAt ?? Date.now();
					const idle = input.ttlDays === undefined;
					const { kind, parent } = (await ctx.get(Workspace, { workspace })).info.value;
					if (kind !== "pi.sessions.session" || parent === null)
						throw forbidden("ephemeral: only chats can be marked temporary");
					await store.markSession({ session: workspace, parent, tag: thing, ttlMs, createdAt, idle }, ctx);
				} finally {
					store.release();
				}
			},
			/** Its values and its session row go with it. The things layer may run this again: both clears are safe to repeat. */
			deleted: async (thing, ctx) => {
				const store = await ctx.get(EphemeralStore, {});
				try {
					await store.clearTag({ tag: thing }, ctx);
					await store.clearSessionByTag({ tag: thing }, ctx);
				} finally {
					store.release();
				}
			},
		});
	});
}
