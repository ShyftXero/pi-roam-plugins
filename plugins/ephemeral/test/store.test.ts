import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	type Facet,
	type Host,
	method,
	obj,
	openStore,
	type PiRoamPrincipal,
	Server,
	sqliteBackend,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import type { TagId } from "../contract.ts";
import { DAY, DEFAULT_DELAY, HOUR } from "../lifetime.ts";
import { ephemeralPlugin } from "../plugin.ts";
import { EphemeralStore, SessionsV1, serveStore, TagsV1 } from "../store.ts";
import { archivesAt, deletesAt } from "../sweep-plan.ts";

const original = {
	session: "s" as WorkspaceId,
	parent: "p" as WorkspaceId,
	tag: "tag" as TagId,
	ttlDays: 3,
	createdAt: 123,
	archivedAt: 5 * DAY,
	state: "archived",
};

async function on(path: string, facet: Facet<PiRoamPrincipal>, work: (host: Host<PiRoamPrincipal>) => Promise<void>) {
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context);
	const host = createHost<PiRoamPrincipal>({
		address: Server(),
		principal: { kind: "server" },
		principalKey: callerKey,
		store,
		onError: (error) => assert.fail(error.kind),
	});
	try {
		await host.load([{ name: "ephemeral", facet }], context);
		await work(host);
	} finally {
		await host.close(context);
		await store.close(context);
	}
}

const OldStore = ephemeralPlugin.local("store", {
	version: 1,
	params: {},
	members: { seedRows: method(obj({})) },
});

const oldFacet = defineFacet((host) => {
	// Register the exact v1 tables on the same object, then write them before opening the v2 store.
	host.serve(OldStore, (_params, self) => {
		const sessions = self.table(SessionsV1);
		const tags = self.table(TagsV1);
		return {
			seedRows: (_args, ctx) =>
				self.tx(async (tx) => {
					tx.put(sessions, original);
					tx.put(tags, { tag: original.tag, ttlDays: original.ttlDays, createdAt: original.createdAt });
					return null;
				}, ctx),
		};
	});
});

const currentFacet = defineFacet(serveStore);

test("existing tag and session rows migrate without changing archive or deletion deadlines", async () => {
	const folder = await mkdtemp(join(tmpdir(), "ephemeral-migration-"));
	const path = join(folder, "store.db");
	try {
		await on(path, oldFacet, async (host) => {
			const store = await host.get(OldStore, {}, context);
			await store.seedRows({}, context);
			store.release();
		});
		await on(path, currentFacet, async (host) => {
			const store = await host.get(EphemeralStore, {}, context);
			assert.deepEqual(await store.getArchiveDelay({}, context), DEFAULT_DELAY);
			await store.setArchiveDelay({ count: 2, unit: "hour" }, context);
			const rows = await store.sessions({}, context);
			assert.equal(rows.length, 1);
			const row = rows[0]!;
			assert.equal(row.idle, false);
			assert.equal(archivesAt(row, 6 * DAY), original.createdAt + 3 * DAY);
			assert.equal(deletesAt(row), original.archivedAt + 10 * DAY);
			const tag = await store.tag.one.page({ tag: original.tag }, 1, context);
			assert.deepEqual(tag.items, [
				{ ttlMs: 3 * DAY, createdAt: original.createdAt, idle: false, archivedAt: original.archivedAt },
			]);
			await store.markSession(
				{
					session: row.session,
					parent: row.parent,
					tag: row.tag,
					createdAt: row.createdAt,
					ttlMs: 2 * HOUR,
					idle: true,
				},
				context,
			);
			store.release();
		});
		await on(path, currentFacet, async (host) => {
			const store = await host.get(EphemeralStore, {}, context);
			assert.deepEqual(await store.getArchiveDelay({}, context), { count: 2, unit: "hour" });
			assert.equal((await store.sessions({}, context))[0]?.ttlMs, 2 * HOUR);
			store.release();
		});
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
