/** The default archive delay selected in Settings. Every new tag stores its resolved duration. */
import { int, lit, obj, type Static, union } from "@earendil-works/pi-roam/v1";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const UNIT_MS = { hour: HOUR, day: DAY, week: 7 * DAY } as const;
export const UNITS = ["hour", "day", "week"] as const;
export const MAX_COUNT = 365;
export const ArchiveDelay = obj({
	count: int({ min: 1, max: MAX_COUNT }),
	unit: union([lit("hour"), lit("day"), lit("week")]),
});
export type ArchiveDelay = Static<typeof ArchiveDelay>;
export const DEFAULT_DELAY: ArchiveDelay = { count: 1, unit: "day" };

export function delayMs({ count, unit }: ArchiveDelay): number {
	return count * UNIT_MS[unit];
}
