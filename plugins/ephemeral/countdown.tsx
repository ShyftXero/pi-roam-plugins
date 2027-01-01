import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { DAY, expectedArchiveAt, HOUR, MINUTE, nextSweepAt } from "./lifetime.ts";
import { messages } from "./messages.ts";
import { archivesAt, isWorking } from "./sweep-plan.ts";

const ACTIVITY = ["activity"] as const;

/** Shared between the chat badge and the tag face. Merely viewing a chat does not refresh its timer. */
export function useArchiveCountdown(workspace: WorkspaceId, mark: Parameters<typeof archivesAt>[0]) {
	const hold = useWorkspace(workspace, ACTIVITY);
	const now = useNow();
	if (hold.kind !== "ready") return { kind: "unknown" } as const;
	const activity = hold.held.data.activity;
	if (isWorking(activity)) return { kind: "working" } as const;
	const at = expectedArchiveAt(archivesAt(mark, activity.touchedAt), now);
	return { kind: "counting", at, remaining: at - now } as const;
}

function useNow() {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const update = () => setNow(Date.now());
		const timer = setInterval(update, 1_000);
		document.addEventListener("visibilitychange", update);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", update);
		};
	}, []);
	return now;
}

function useDuration() {
	const { t } = useMessages(messages);
	return (ms: number) => {
		if (ms >= DAY) return t("durationDay", Math.ceil(ms / DAY));
		if (ms < MINUTE) return t("durationSecond", Math.max(1, Math.ceil(ms / 1_000)));
		const minutes = Math.ceil(ms / MINUTE);
		if (minutes < HOUR / MINUTE) return t("durationMinute", minutes);
		const hours = Math.floor(minutes / 60);
		return minutes % 60 ? t("durationHourMinute", hours, minutes % 60) : t("durationHour", hours);
	};
}

export function ArchiveCountdown({
	workspace,
	mark,
}: {
	workspace: WorkspaceId;
	mark: Parameters<typeof archivesAt>[0];
}) {
	const { t } = useMessages(messages);
	const duration = useDuration();
	const countdown = useArchiveCountdown(workspace, mark);
	if (countdown.kind !== "counting") return t(countdown.kind === "working" ? "working" : "timingUnknown");
	return (
		<time
			dateTime={new Date(countdown.at).toISOString()}
			title={new Date(countdown.at).toLocaleString()}
			data-ephemeral-near={countdown.remaining <= mark.ttlMs / 5 ? "" : undefined}
		>
			{t("archiveCountdown", duration(countdown.remaining))}
		</time>
	);
}

export function NextSweepCountdown() {
	const { t } = useMessages(messages);
	const now = useNow();
	const duration = useDuration();
	return <span data-ephemeral-next-sweep="">{t("nextSweep", duration(nextSweepAt(now) - now))}</span>;
}
