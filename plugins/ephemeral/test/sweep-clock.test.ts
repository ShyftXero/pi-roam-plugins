import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import {
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type KindName,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, testServer, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { Tag } from "../contract.ts";
import { DAY, HOUR, MINUTE } from "../lifetime.ts";
import { ephemeralServer } from "../server.ts";
import { EphemeralStore } from "../store.ts";
import { processSweep, type SweepIndex } from "../sweep.ts";

const sessionKind = "pi.sessions.session" as KindName;

test("the server clock archives due chats without making a session; deletion requires a still-archived chat", async () => {
	const server = await testServer({ facets: [{ name: "ephemeral", facet: ephemeralServer(100) }] }, context);
	try {
		const person = await owner(server, context);
		const things = await thingsStore(server.host, context);
		const by = { kind: "person", person: person.person } as const;
		const make = (name: string) =>
			things.makeWorkspace({ kind: sessionKind, name, workspace: things.pi, input: {}, by }, context);
		const mark = (workspace: WorkspaceId, createdAt: number) =>
			things.make(
				{ kind: Tag.name, workspace, name: "Temporary chat", input: { createdAt, ttlDays: 1 }, by },
				context,
			);
		const [due, restored, fresh, ordinary] = await Promise.all([
			make("Due"),
			make("Restored"),
			make("Fresh"),
			make("Not temporary"),
		]);
		const now = Date.now();
		await mark(due, now - 2 * DAY);
		await mark(restored, now - 2 * DAY);
		await mark(fresh, now);
		const store = await server.host.get(EphemeralStore, {}, context);
		try {
			for (let retry = 0; retry < 45; retry++) {
				if (
					(await store.rowOf({ session: due }, context))?.state === "archived" &&
					(await store.rowOf({ session: restored }, context))?.state === "archived"
				)
					break;
				await delay(100);
			}
			const archived = await things.workspace(due, context);
			assert.ok(archived && archived.archivedAt > 0, JSON.stringify(server.errors));
			assert.equal((await store.rowOf({ session: due }, context))?.state, "archived");
			assert.equal((await things.workspace(fresh, context))?.archivedAt, 0);
			assert.equal((await things.workspace(ordinary, context))?.archivedAt, 0);
			assert.deepEqual(
				new Set(
					(await things.children(things.pi, context))
						.filter((row) => row.kind === sessionKind)
						.map((row) => row.workspace),
				),
				new Set([due, restored, fresh, ordinary]),
			);
			await things.setArchived({ workspace: restored, parent: things.pi, archived: false }, context);
			// Advance only the executor's clock. The fixture uses the same actual archive/removal APIs as production.
			const run = (at: number) => runSweep(server, store, person, at);
			const indexed = await store.rowOf({ session: due }, context);
			assert.ok(indexed !== null);
			let report = await run(indexed.archivedAt + 10 * DAY - 1);
			assert.equal(report.deleted.length, 0);
			report = await run(Math.max(indexed.archivedAt, archived.archivedAt) + 10 * DAY + 1000);
			assert.deepEqual(report.deleted, [due]);
			assert.equal(await things.workspace(due, context), undefined);
			assert.equal(await store.rowOf({ session: due }, context), null);
			assert.equal((await things.workspace(restored, context))?.archivedAt, 0);
			assert.ok(report.skipped.includes(restored));
			assert.deepEqual(server.errors, []);
		} finally {
			store.release();
		}
	} finally {
		await server.close(context);
	}
});

function runSweep(
	server: Awaited<ReturnType<typeof testServer>>,
	store: Omit<SweepIndex, "allRows"> & {
		sessions: SweepIndex["allRows"];
	},
	person: Awaited<ReturnType<typeof owner>>,
	at: number,
) {
	return server.host.root(
		(ctx) =>
			processSweep(
				{
					allRows: store.sessions,
					rowOf: store.rowOf,
					archiveSession: store.archiveSession,
					clearSession: store.clearSession,
					clearTag: store.clearTag,
				},
				ctx,
				at,
			),
		context,
		{ principal: person },
	);
}

test("new messages and completed replies defer the server sweep; a busy chat is never archived", async () => {
	const server = await testServer({ facets: [{ name: "ephemeral", facet: ephemeralServer() }] }, context);
	try {
		const person = await owner(server, context);
		const things = await thingsStore(server.host, context);
		const by = { kind: "person", person: person.person } as const;
		const session = await things.makeWorkspace(
			{ kind: sessionKind, name: "Active chat", workspace: things.pi, input: {}, by },
			context,
		);
		await things.make({ kind: Tag.name, workspace: session, name: "Temporary chat", input: {}, by }, context);
		const store = await server.host.get(EphemeralStore, {}, context);
		try {
			const row = await store.rowOf({ session }, context);
			assert.ok(row?.idle);
			assert.equal(row.ttlMs, HOUR);
			const sentAt = row.createdAt + 40 * MINUTE;
			const answeredAt = sentAt + 90 * MINUTE;
			const facts = (at: number, attention: "working" | "none") =>
				server.host.root(async (ctx) => {
					await setRowFacts(
						await ctx.get(Things, {}),
						{ name: sessionKind },
						{ row: session, touchedAt: at as EpochMs, attention },
						ctx,
					);
				}, context);
			await facts(sentAt, "none");
			assert.deepEqual((await runSweep(server, store, person, row.createdAt + HOUR)).archived, []);
			await facts(sentAt, "working");
			assert.deepEqual((await runSweep(server, store, person, sentAt + HOUR)).archived, []);
			await facts(answeredAt, "none");
			assert.deepEqual((await runSweep(server, store, person, answeredAt + HOUR - 1)).archived, []);
			assert.equal((await things.workspace(session, context))?.archivedAt, 0);
			assert.deepEqual((await runSweep(server, store, person, answeredAt + HOUR)).archived, [session]);
			assert.ok((await store.rowOf({ session }, context))?.archivedAt);
			assert.deepEqual(server.errors, []);
		} finally {
			store.release();
		}
	} finally {
		await server.close(context);
	}
});
