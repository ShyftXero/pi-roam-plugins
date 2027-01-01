import { type ThingViewProps, useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import styles from "./banner.module.css";
import { Tag, type TagId } from "./contract.ts";
import { ArchiveCountdown, NextSweepCountdown } from "./countdown.tsx";
import { messages } from "./messages.ts";

export const TAG_READ = ["ttlMs", "createdAt", "idle", "archivedAt"] as const;

/** A simple ghost glyph — the "temporary / incognito" mark. */
export function GhostIcon() {
	return (
		<svg
			className={styles.icon}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			aria-hidden="true"
		>
			<path d="M5 20V9a7 7 0 0 1 14 0v11l-2.3-1.6L14.4 20l-2.4-1.6L9.6 20l-2.3-1.4L5 20Z" strokeLinejoin="round" />
			<circle cx="9.5" cy="10" r="1" fill="currentColor" stroke="none" />
			<circle cx="14.5" cy="10" r="1" fill="currentColor" stroke="none" />
		</svg>
	);
}

type TagProps = ThingViewProps<typeof Tag, typeof TAG_READ, undefined>;

function Pill({ workspace, mark }: { workspace: TagProps["workspace"]; mark: TagProps["held"]["data"] }) {
	const { t } = useMessages(messages);
	return (
		<span className={styles.pill} data-ephemeral-session={workspace}>
			<GhostIcon />
			<span className={styles.label}>{t("banner")}</span>
			<span aria-hidden="true" className={styles.sep}>
				·
			</span>
			<span className={styles.time}>
				{mark.archivedAt > 0 ? t("timerOff") : <ArchiveCountdown workspace={workspace} mark={mark} />}
			</span>
		</span>
	);
}

/** Under the composer in the regular chat view, including on a phone. */
export function Banner({ where }: ComposerButtonProps) {
	const session = where.session;
	return session === undefined ? null : <SessionBanner key={session} session={session} />;
}

function SessionBanner({ session }: { session: NonNullable<ComposerButtonProps["where"]["session"]> }) {
	const list = useThings(session, { kind: Tag });
	const tagId = list.kind === "ready" ? (list.rows[0]?.thing as TagId | undefined) : undefined;
	const hold = useThing(Tag, session, tagId, TAG_READ);
	if (hold.kind !== "ready" || hold.held.data.ttlMs <= 0) return null;
	return <Pill workspace={session} mark={hold.held.data} />;
}

/** The same chat countdown and the next server sweep on the tag's own face. */
export function TagFace({ held, workspace }: TagProps) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.face} data-ephemeral-tag={workspace}>
			{held.data.ttlMs > 0 && <Pill workspace={workspace} mark={held.data} />}
			<NextSweepCountdown />
			<div>{t("boardBlurb")}</div>
		</div>
	);
}
