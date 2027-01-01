// A host-lifetime server clock. No agent, session, or command is created for a tick.
import {
	contribute,
	type FacetHost,
	type PiRoamPrincipal,
	reportError,
	sleep,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { People, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { nextSweepAt, SWEEP_INTERVAL } from "./lifetime.ts";
import { ephemeralPlugin } from "./plugin.ts";
import { EphemeralStore } from "./store.ts";
import { processSweep } from "./sweep.ts";

const PASS_TIMEOUT_MS = 5 * 60_000;

export function serveSweepClock(host: FacetHost<PiRoamPrincipal>, interval = SWEEP_INTERVAL): void {
	contribute(host, ephemeralPlugin.id("sweep-clock"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const store = self.get(EphemeralStore, {});
		self.onLive(async (live) => {
			while (!live.abortSignal?.aborted) {
				const now = Date.now();
				await sleep(nextSweepAt(now, interval) - now, live);
				if (live.abortSignal?.aborted) break;
				try {
					const pass = withAbortSignal(AbortSignal.timeout(PASS_TIMEOUT_MS), live);
					const { host } = runtime.value;
					const owner = await host.root(async (ctx) => (await ctx.get(People, {})).owner({}, ctx), pass);
					await host.root(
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
							),
						pass,
						{ principal: { kind: "person", ...owner } },
					);
				} catch (error) {
					if (!live.abortSignal?.aborted) reportError("ephemeral: scheduled sweep", error, live);
				}
			}
		});
	});
}
