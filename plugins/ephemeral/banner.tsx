// The temporary-chat banner and the tag's face.
//
// The banner is a header item in every session (`SessionParts`, slot `header`). For a session that has an ephemeral tag
// it shows a muted, dashed "Temporary" pill with a live countdown to its archive; the pill ages as the chat nears that
// time (its colour warms and it fades), so an old burner looks visibly spent. A session with no tag shows nothing.

import { type ThingViewProps, useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import type { SessionPartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type CSSProperties, useEffect, useState } from "react";
import styles from "./banner.module.css";
import { Tag, type TagId } from "./contract.ts";
import { DAY, HOUR } from "./lifetime.ts";
import { messages } from "./messages.ts";

const TAG_READ = ["ttlMs", "createdAt"] as const;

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

/** "in 3d" / "in 5h" / "in 12m" / "now". */
function until(ms: number): string {
	if (ms <= 0) return "now";
	if (ms >= DAY) return `in ${Math.round(ms / DAY)}d`;
	if (ms >= HOUR) return `in ${Math.round(ms / HOUR)}h`;
	return `in ${Math.max(1, Math.round(ms / 60_000))}m`;
}

/** The look at a given point in a chat's life: fresh (fraction 0) → spent (fraction 1). */
function ageStyle(fraction: number): CSSProperties {
	const f = Math.min(1, Math.max(0, fraction));
	// Fresh chats are cool grey; as they age they warm toward amber and fade.
	const hue = 220 - 180 * f; // 220 (cool) → 40 (amber)
	const sat = 12 + 48 * f;
	const opacity = 1 - 0.45 * f;
	return {
		"--pill-fg": `hsl(${hue} ${sat}% 45%)`,
		"--pill-border": `hsl(${hue} ${sat}% 55% / 0.55)`,
		"--pill-bg": `hsl(${hue} ${sat}% 50% / 0.08)`,
		"--pill-opacity": String(opacity),
	} as CSSProperties;
}

/** A clock that ticks every 30s, for live countdowns. */
function useNow(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

/** The pill itself, at a point in a chat's life. */
function Pill({ ttlMs, createdAt, now }: { readonly ttlMs: number; readonly createdAt: number; readonly now: number }) {
	const { t } = useMessages(messages);
	const archivesAt = createdAt + ttlMs;
	const remaining = archivesAt - now;
	const fraction = createdAt > 0 ? (now - createdAt) / ttlMs : 0;
	const due = remaining <= 0;
	return (
		<span
			className={`${styles.pill}${due ? ` ${styles.due}` : ""}`}
			style={ageStyle(fraction)}
			title={t("boardBlurb")}
		>
			<GhostIcon />
			<span className={styles.label}>{t("banner")}</span>
			<span className={styles.sep}>·</span>
			<span className={styles.time}>{due ? t("expired") : `${t("archives")} ${until(remaining)}`}</span>
		</span>
	);
}

/** The header pill for an ephemeral session (nothing for a session that is not ephemeral). */
export function Banner({ session }: SessionPartProps) {
	const list = useThings(session, { kind: Tag });
	const tagId: TagId | undefined = list.kind === "ready" ? (list.rows[0]?.thing as TagId | undefined) : undefined;
	const hold = useThing(Tag, session, tagId, TAG_READ);
	const now = useNow();
	if (hold.kind !== "ready") return null;
	const { ttlMs, createdAt } = hold.held.data;
	if (ttlMs <= 0 || createdAt <= 0) return null;
	return <span data-ephemeral-session={session}>{<Pill ttlMs={ttlMs} createdAt={createdAt} now={now} />}</span>;
}

/** The tag thing's own face (when opened): the same mark, with its countdown and the explainer. */
export function TagFace({ held, workspace }: ThingViewProps<typeof Tag, typeof TAG_READ, undefined>) {
	const { t } = useMessages(messages);
	const { ttlMs, createdAt } = held.data;
	const now = useNow();
	return (
		<div className={styles.face} data-ephemeral-tag={workspace}>
			<Pill ttlMs={ttlMs} createdAt={createdAt} now={now} />
			<div>{t("boardBlurb")}</div>
		</div>
	);
}
