// Both the server clock and an explicit manual sweep use these same checks and the caller's normal Move rights.
import {
	ArchivedList,
	type ArchivedRow,
	type Ctx,
	type PiRoamPrincipal,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { TagId } from "./contract.ts";
import { DAY } from "./lifetime.ts";
import { archivesAt, DELETE_AFTER_DAYS, deletesAt, isWorking, type Row, sweepPlan } from "./sweep-plan.ts";

type SweepCtx = Ctx<PiRoamPrincipal>;
const SESSION_KIND = "pi.sessions.session";

export type SweepIndex = {
	allRows(args: Record<string, never>, ctx: SweepCtx): Promise<Row[]>;
	rowOf(args: { session: WorkspaceId }, ctx: SweepCtx): Promise<Row | null>;
	archiveSession(args: { session: WorkspaceId; archivedAt: number }, ctx: SweepCtx): Promise<null>;
	clearSession(args: { session: WorkspaceId }, ctx: SweepCtx): Promise<null>;
	clearTag(args: { tag: TagId }, ctx: SweepCtx): Promise<null>;
};

export async function processSweep(index: SweepIndex, ctx: SweepCtx, now = Date.now()) {
	const plan = sweepPlan(await index.allRows({}, ctx), now);
	const archived: WorkspaceId[] = [];
	const deleted: WorkspaceId[] = [];
	const skipped: WorkspaceId[] = [];

	for (const row of plan.archive) {
		ctx.abortSignal?.throwIfAborted();
		try {
			const workspace = await ctx.get(Workspace, { workspace: row.session });
			const info = workspace.info.value;
			const mover = withTicks(await ctx.get(Workspace, { workspace: row.parent }), "move");
			if (
				!info.present ||
				info.kind !== SESSION_KIND ||
				info.parent !== row.parent ||
				mover === undefined ||
				!workspace.activity
			) {
				skipped.push(row.session);
				continue;
			}
			// Follow the session's persisted message/run facts, not browser presence or the worker itself.
			const activity = await workspace.activity.watch(ctx);
			try {
				const current = await index.rowOf({ session: row.session }, ctx);
				if (
					current?.tag === row.tag &&
					current.state === "active" &&
					!isWorking(activity.value) &&
					now >= archivesAt(current, activity.value.touchedAt)
				) {
					ctx.abortSignal?.throwIfAborted();
					const result = await mover.archiveWorkspace({ workspace: row.session, archived: true }, ctx);
					if (result.archived) {
						await index.archiveSession({ session: row.session, archivedAt: Math.max(now, Date.now()) }, ctx);
						archived.push(row.session);
						continue;
					}
				}
			} finally {
				await activity.stop();
			}
			skipped.push(row.session);
		} catch {
			skipped.push(row.session);
		}
	}

	for (const row of plan.delete) {
		ctx.abortSignal?.throwIfAborted();
		try {
			const mover = withTicks(await ctx.get(Workspace, { workspace: row.parent }), "move");
			const current = await index.rowOf({ session: row.session }, ctx);
			if (
				mover === undefined ||
				current?.tag !== row.tag ||
				current.state !== "archived" ||
				current.archivedAt <= 0 ||
				now < deletesAt(current)
			) {
				skipped.push(row.session);
				continue;
			}
			// The index alone is not proof: a user may have restored this chat or archived it again more recently.
			const saved = await actualArchive(row, ctx);
			if (saved === undefined || saved.kind !== SESSION_KIND || now < saved.archivedAt + DELETE_AFTER_DAYS * DAY) {
				skipped.push(row.session);
				continue;
			}
			// Do not use an earlier snapshot of whether the chat is still in the archive.
			ctx.abortSignal?.throwIfAborted();
			await mover.removeWorkspace({ workspace: row.session }, ctx);
			await index.clearSession({ session: row.session }, ctx);
			await index.clearTag({ tag: row.tag }, ctx);
			deleted.push(row.session);
		} catch {
			skipped.push(row.session);
		}
	}
	return { archived, deleted, active: plan.active, skipped, now };
}

/** Read the currently archived workspace, directly below its live parent, under the same person's rights. */
async function actualArchive(row: Row, ctx: SweepCtx): Promise<ArchivedRow | undefined> {
	const list = await ctx.get(ArchivedList, { workspace: row.parent, screen: uuidv7() });
	const watch = await list.list.watch(ctx);
	try {
		let page = watch.value;
		for (;;) {
			const match = page.rows.find((entry) => entry.workspace === row.session && entry.parent === row.parent);
			if (match !== undefined || !page.moreAfter) return match;
			await list.more(ctx);
			const previous = page;
			page = await until(list.list, (next) => next !== previous, ctx);
		}
	} finally {
		await watch.stop();
	}
}
