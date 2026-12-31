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

/** When session `row` archives (epoch ms). */
export function archivesAt(row: Pick<Row, "createdAt" | "ttlMs">): number {
	return row.createdAt + row.ttlMs;
}

/** When session `row` is deleted (epoch ms), or 0 while it has not archived. */
export function deletesAt(row: Pick<Row, "archivedAt">): number {
	return row.archivedAt > 0 ? row.archivedAt + DELETE_AFTER_DAYS * DAY : 0;
}

/** The sweep's plan at time `now`: which rows to archive, which to delete, and how many stay. */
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
