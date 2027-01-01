// The ephemeral-chats store: one row per ephemeral session (the sweep's index, which outlives the session's archival).
// The countdown reads the same index by tag. The old tags table is kept only for legacy cleanup.
import {
	arr,
	bool,
	eq,
	evolveTable,
	type FacetHost,
	int,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionRow, TagId } from "./contract.ts";
import { ArchiveDelay, DAY, DEFAULT_DELAY } from "./lifetime.ts";
import { ephemeralPlugin } from "./plugin.ts";

/** The plugin's store: the sessions index and saved default archive delay. */
export const EphemeralStore = ephemeralPlugin.local("store", {
	version: 4,
	params: {},
	members: {
		archiveDelay: queries(ArchiveDelay, { current: obj({}) }),
		getArchiveDelay: method(obj({}), ArchiveDelay),
		setArchiveDelay: method(ArchiveDelay),
		/** Tag `tag`'s values; none while never set. */
		tag: queries(obj({ ttlMs: int(), createdAt: int(), idle: bool(), archivedAt: int() }), {
			one: obj({ tag: TagId }),
		}),
		/** Every ephemeral session's row (the sweep reads them all). */
		sessions: method(obj({}), arr(SessionRow)),
		rowOf: method(obj({ session: WorkspaceId }), union([SessionRow, nul()])),
		/** Marks a session ephemeral (upsert): active, not yet archived. */
		markSession: method(
			obj({ session: WorkspaceId, parent: WorkspaceId, tag: TagId, ttlMs: int(), createdAt: int(), idle: bool() }),
		),
		/** Records a session's archival. */
		archiveSession: method(obj({ session: WorkspaceId, archivedAt: int() })),
		/** Removes a session's row. Safe to repeat. */
		clearSession: method(obj({ session: WorkspaceId })),
		/** Removes the session row carrying tag `tag`. Safe to repeat. */
		clearSessionByTag: method(obj({ tag: TagId })),
		/** Removes a tag's row. Safe to repeat. */
		clearTag: method(obj({ tag: TagId })),
	},
});

/** One row per ephemeral session. */
export const SessionsV1 = ephemeralPlugin.table("sessions", {
	version: 1,
	columns: {
		session: WorkspaceId,
		parent: WorkspaceId,
		tag: TagId,
		ttlDays: int(),
		createdAt: int(),
		archivedAt: int(),
		state: str(),
	},
	key: ["session"],
});

/** One row per tag thing. */
export const TagsV1 = ephemeralPlugin.table("tags", {
	version: 1,
	columns: { tag: TagId, ttlDays: int(), createdAt: int() },
	key: ["tag"],
});

// Convert the two existing tables in place; do not move deadlines or reset archival state.
const SessionsV2 = evolveTable(SessionsV1, (t) =>
	t
		.add("ttlMs", int({ default: DAY }))
		.rows(({ ttlDays }) => ({ ttlMs: ttlDays * DAY }))
		.drop("ttlDays"),
);
const Tags = evolveTable(TagsV1, (t) =>
	t
		.add("ttlMs", int({ default: DAY }))
		.rows(({ ttlDays }) => ({ ttlMs: ttlDays * DAY }))
		.drop("ttlDays"),
);

// Preserve pre-upgrade fixed timers; only a new default mark opts into inactivity.
const Sessions = evolveTable(SessionsV2, (t) => t.add("idle", bool({ default: false })));

const Settings = ephemeralPlugin.table("settings", {
	version: 1,
	columns: { key: str(), count: int(), unit: str<ArchiveDelay["unit"]>() },
	key: ["key"],
});
const DEFAULT_KEY = { key: "default" };

/** Serves `EphemeralStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(EphemeralStore, (_params, self) => {
		const sessions = self.table(Sessions);
		const tags = self.table(Tags);
		const settings = self.table(Settings);
		return {
			archiveDelay: self.queries(
				settings,
				{ map: ({ count, unit }) => ({ count, unit }), reads: ["count", "unit"] },
				{ current: (_args: object) => query(Settings).where((row) => eq(row.key, DEFAULT_KEY.key)) },
			),
			getArchiveDelay: (_args, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(settings, DEFAULT_KEY);
					return row === undefined ? DEFAULT_DELAY : { count: row.count, unit: row.unit };
				}, ctx),
			setArchiveDelay: (delay, ctx) =>
				self.tx(async (tx) => {
					tx.put(settings, { ...DEFAULT_KEY, ...delay });
					return null;
				}, ctx),
			tag: self.queries(
				sessions,
				{
					map: ({ ttlMs, createdAt, idle, archivedAt }) => ({ ttlMs, createdAt, idle, archivedAt }),
					reads: ["ttlMs", "createdAt", "idle", "archivedAt"],
				},
				{ one: ({ tag }: { tag: TagId }) => query(Sessions).where((row) => eq(row.tag, tag)) },
			),
			sessions: (_args, ctx) =>
				self.tx(async (tx) => {
					const out: Static<typeof SessionRow>[] = [];
					for await (const row of tx.rows(sessions, query(Sessions))) out.push(row);
					return out;
				}, ctx),
			rowOf: ({ session }, ctx) => self.tx(async (tx) => (await tx.get(sessions, { session })) ?? null, ctx),
			markSession: ({ session, parent, tag, ttlMs, createdAt, idle }, ctx) =>
				self.tx(async (tx) => {
					tx.put(sessions, { session, parent, tag, ttlMs, createdAt, idle, archivedAt: 0, state: "active" });
					return null;
				}, ctx),
			archiveSession: ({ session, archivedAt }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(sessions, { session });
					if (row !== undefined) tx.update(sessions, { session }, { archivedAt, state: "archived" });
					return null;
				}, ctx),
			clearSession: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(sessions, { session });
					return null;
				}, ctx),
			clearSessionByTag: ({ tag }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(sessions, (row) => eq(row.tag, tag));
					return null;
				}, ctx),
			clearTag: ({ tag }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(tags, { tag });
					return null;
				}, ctx),
		};
	});
}
