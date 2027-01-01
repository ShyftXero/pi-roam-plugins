// The sweep's timing: archive a chat once it is past its lifetime, and delete it 10 days after it archived (never from
// when it was created). Boundaries are inclusive (>=).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, DEFAULT_DELAY, delayMs, expectedArchiveAt, HOUR, MINUTE, nextSweepAt } from "../lifetime.ts";
import type { Row } from "../sweep-plan.ts";
import { archivesAt, deletesAt, sweepPlan } from "../sweep-plan.ts";

const base = (over: Partial<Row>): Row => ({
	session: "s" as Row["session"],
	parent: "p" as Row["parent"],
	tag: "t" as Row["tag"],
	ttlMs: 1 * DAY,
	createdAt: 0,
	archivedAt: 0,
	state: "active",
	idle: false,
	...over,
});

test("an active chat archives exactly at its lifetime, not before", () => {
	const row = base({ ttlMs: 3 * DAY, createdAt: 1_000, state: "active" });
	const at = archivesAt(row); // 1_000 + 3 days
	assert.equal(at, 1_000 + 3 * DAY);

	assert.deepEqual(sweepPlan([row], at - 1).archive, []);
	assert.equal(sweepPlan([row], at - 1).active, 1);
	assert.deepEqual(
		sweepPlan([row], at).archive.map((r) => r.session),
		["s"],
	);
});

test("an archived chat deletes exactly 10 days after it archived", () => {
	const archivedAt = 5_000_000;
	const row = base({ state: "archived", archivedAt });
	const at = deletesAt(row); // archivedAt + 10 days
	assert.equal(at, archivedAt + 10 * DAY);

	assert.deepEqual(sweepPlan([row], at - 1).delete, []);
	assert.equal(sweepPlan([row], at - 1).active, 1); // still counted as outstanding
	assert.deepEqual(
		sweepPlan([row], at).delete.map((r) => r.session),
		["s"],
	);
});

test("the 10 days run from the archive, not from creation", () => {
	// Created long ago, archived just now: it must not delete for another 10 days.
	const now = 100 * DAY;
	const row = base({ ttlMs: 7 * DAY, createdAt: 0, state: "archived", archivedAt: now });
	assert.deepEqual(sweepPlan([row], now).delete, []);
	assert.deepEqual(sweepPlan([row], now + 10 * DAY - 1).delete, []);
	assert.equal(sweepPlan([row], now + 10 * DAY).delete.length, 1);
});

test("a mixed set is split into archive, delete and active", () => {
	const now = 50 * DAY;
	const rows: Row[] = [
		base({ session: "due-archive" as Row["session"], ttlMs: 1 * DAY, createdAt: now - 2 * DAY, state: "active" }),
		base({ session: "fresh" as Row["session"], ttlMs: 7 * DAY, createdAt: now - DAY, state: "active" }),
		base({ session: "due-delete" as Row["session"], state: "archived", archivedAt: now - 11 * DAY }),
		base({ session: "recent-archive" as Row["session"], state: "archived", archivedAt: now - DAY }),
	];
	const plan = sweepPlan(rows, now);
	assert.deepEqual(
		plan.archive.map((r) => r.session),
		["due-archive"],
	);
	assert.deepEqual(
		plan.delete.map((r) => r.session),
		["due-delete"],
	);
	assert.equal(plan.active, 2);
});

test("the hourly deadline is exact and different units resolve to milliseconds", () => {
	const row = base({ ttlMs: delayMs({ count: 2, unit: "hour" }), createdAt: 123 });
	assert.equal(archivesAt(row), 123 + 2 * HOUR);
	assert.equal(sweepPlan([row], 123 + 2 * HOUR - 1).archive.length, 0);
	assert.deepEqual(sweepPlan([row], 123 + 2 * HOUR).archive, [row]);
	assert.equal(delayMs({ count: 3, unit: "day" }), 3 * DAY);
	assert.equal(delayMs({ count: 2, unit: "week" }), 14 * DAY);
});

test("new default is one hour since the latest interaction or mark, whichever is later", () => {
	const row = base({ ttlMs: delayMs(DEFAULT_DELAY), createdAt: 100, idle: true });
	assert.equal(row.ttlMs, HOUR);
	assert.equal(archivesAt(row, 0), 100 + HOUR);
	assert.equal(archivesAt(row, 50), 100 + HOUR);
	assert.equal(archivesAt(row, 500), 500 + HOUR);
	assert.equal(archivesAt({ ...row, idle: false }, 500), 100 + HOUR);
});

test("per-chat countdown aligns with the first scheduled minute at or after its deadline", () => {
	assert.equal(nextSweepAt(2 * MINUTE), 3 * MINUTE);
	assert.equal(expectedArchiveAt(3 * MINUTE, 2 * MINUTE), 3 * MINUTE);
	assert.equal(expectedArchiveAt(3 * MINUTE + 1, 2 * MINUTE), 4 * MINUTE);
	assert.equal(expectedArchiveAt(MINUTE, 2 * MINUTE), 3 * MINUTE);
});
