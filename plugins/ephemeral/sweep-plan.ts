// The sweep's decision, as a pure function so it can be tested without the things layer: given the stored rows and the
// current time, which sessions to archive (active and past their lifetime) and which to permanently delete (archived at
// least 10 days ago). The worker tool carries each decision out; the server test drives this directly.
import type { Static } from "@earendil-works/pi-roam/v1";
import type { SessionRow } from "./contract.ts";

import { DAY } from "./lifetime.ts";
/** Days after archival a burner is permanently deleted. */
export const DELETE_AFTER_DAYS = 10;
/** The lifetimes a chat may be given. */
export const LIFETIMES = [1, 3, 7];

export type Row = Static<typeof SessionRow>;

/** Earliest archive time (epoch ms). Before there is a message, start at the mark. */
export function archivesAt(row: Pick<Row, "createdAt" | "ttlMs" | "idle">, touchedAt = 0): number {
	return (row.idle ? Math.max(row.createdAt, touchedAt) : row.createdAt) + row.ttlMs;
}

/** Prefer the busy count too: a failed conversation can coexist with another that's still running. */
export function isWorking({ attention, summary }: { attention: string; summary: { busy?: unknown } | null }): boolean {
	return attention === "working" || (typeof summary?.busy === "number" && summary.busy > 0);
}

/** When session `row` is deleted (epoch ms), or 0 while it has not archived. */
export function deletesAt(row: Pick<Row, "archivedAt">): number {
	return row.archivedAt > 0 ? row.archivedAt + DELETE_AFTER_DAYS * DAY : 0;
}

/** Candidates from the index alone; the executor checks live activity before archiving. */
export function sweepPlan(rows: readonly Row[], now: number): { archive: Row[]; delete: Row[]; active: number } {
	const archive: Row[] = [];
	const toDelete: Row[] = [];
	let active = 0;
	for (const row of rows) {
		if (row.state === "active" && now >= archivesAt(row)) archive.push(row);
		else if (row.state === "archived" && row.archivedAt > 0 && now >= deletesAt(row)) toDelete.push(row);
		else active++;
	}
	return { archive, delete: toDelete, active };
}
