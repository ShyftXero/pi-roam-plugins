// The composer toggle: a one-tap switch beside the input that makes a chat temporary (a burner) or clears it.
//
// In a session it makes/removes an `ephemeral.tag` directly (the tag's `making` writes the sweep index). On the start
// screen ("What do you want to do?") there is no session yet, so it records a short-lived intent in the browser; the
// new session marks itself on load (`EphemeralIntent`, a composer part), within a 90s window, only if it has no tag, and
// once. All creation paths resolve the default archive delay when the tag is made.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useMakeIn, useMessages, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import styles from "./banner.module.css";
import { GhostIcon } from "./banner.tsx";
import { Tag, type TagId } from "./contract.ts";
import { messages } from "./messages.ts";

/** How long a start-screen intent stays good before it is dropped (ms). */
const INTENT_WINDOW = 90_000;
const PENDING_KEY = "ephemeral:pending";
const NO_READ = [] as const;
const INFO = ["info"] as const;

type Pending = { readonly at: number; readonly parent: WorkspaceId };

function readPending(): Pending | null {
	try {
		const raw = sessionStorage.getItem(PENDING_KEY);
		if (raw === null) return null;
		const p: unknown = JSON.parse(raw);
		if (
			p !== null &&
			typeof p === "object" &&
			typeof (p as Pending).at === "number" &&
			Date.now() - (p as Pending).at <= INTENT_WINDOW &&
			typeof (p as Pending).parent === "string"
		) {
			return p as Pending;
		}
	} catch {
		// Unreadable; treat as none.
	}
	return null;
}

/** Arms the "next new chat is a burner" intent (used by the rail's New-temporary action). */
export function armBurnerIntent(parent: WorkspaceId): void {
	try {
		sessionStorage.setItem(PENDING_KEY, JSON.stringify({ at: Date.now(), parent }));
	} catch {
		// No storage; the toggle just won't carry to the new session.
	}
}

function clearPending(): void {
	try {
		sessionStorage.removeItem(PENDING_KEY);
	} catch {
		// Nothing to do.
	}
}

/** The toggle, dispatched by whether we are in a session or on the start screen. */
export function ComposerToggle({ where }: ComposerButtonProps) {
	return where.session === undefined ? (
		<StartToggle key={where.workspace} parent={where.workspace} />
	) : (
		<SessionToggle session={where.workspace} />
	);
}

/** In a session: make or remove the tag now. */
function SessionToggle({ session }: { readonly session: WorkspaceId }) {
	const list = useThings(session, { kind: Tag });
	const ws = useWorkspace(session, NO_READ);
	const makeIn = useMakeIn();
	const action = useAction();
	const { t } = useMessages(messages);

	const tagId: TagId | undefined = list.kind === "ready" ? (list.rows[0]?.thing as TagId | undefined) : undefined;
	const on = tagId !== undefined;
	const move = ws.kind === "ready" ? ws.held.can.move : undefined;
	const disabled = action.pending || list.kind !== "ready" || (on ? move === undefined : false);

	const toggle = () => {
		if (disabled) return;
		if (on && tagId !== undefined && move !== undefined) {
			const id = tagId;
			action.run((ctx) => move.removeThing({ thing: id }, ctx));
		} else if (!on) {
			action.run((ctx) => makeIn(session, Tag, { name: "Temporary chat", input: {} }, ctx));
		}
	};

	return <ToggleButton on={on} disabled={disabled} onClick={toggle} t={t} />;
}

/** On the start screen: record (or clear) the intent for the chat the next message makes. */
function StartToggle({ parent }: { parent: WorkspaceId }) {
	const { t } = useMessages(messages);
	const [on, setOn] = useState(() => readPending()?.parent === parent);
	const toggle = () => {
		if (on) {
			clearPending();
			setOn(false);
		} else {
			armBurnerIntent(parent);
			setOn(true);
		}
	};
	return <ToggleButton on={on} disabled={false} onClick={toggle} t={t} />;
}

/** The shared button. */
function ToggleButton({
	on,
	disabled,
	onClick,
	t,
}: {
	readonly on: boolean;
	readonly disabled: boolean;
	readonly onClick: () => void;
	readonly t: (key: "toggleOn" | "toggleOff") => string;
}) {
	return (
		<button
			type="button"
			className={`${styles.toggle}${on ? ` ${styles.toggleOn}` : ""}`}
			aria-pressed={on}
			aria-label={on ? t("toggleOff") : t("toggleOn")}
			title={on ? t("toggleOff") : t("toggleOn")}
			disabled={disabled}
			onClick={onClick}
			data-ephemeral-toggle={on ? "on" : "off"}
		>
			<GhostIcon />
		</button>
	);
}

/**
 * A composer part (renders nothing) that applies a start-screen intent to the session that was just made: if a recent
 * intent is pending and this session has no tag yet, it marks it once and clears the intent.
 */
export function EphemeralIntent({ where }: ComposerButtonProps) {
	const session = where.session;
	return session === undefined ? null : <MarkIntendedSession key={session} session={session} />;
}

function MarkIntendedSession({ session }: { session: WorkspaceId }) {
	const ws = useWorkspace(session, INFO);
	const parent = ws.kind === "ready" ? ws.held.data.info.parent : undefined;
	const list = useThings(session, { kind: Tag });
	const makeIn = useMakeIn();
	const action = useAction();
	const done = useRef(false);

	useEffect(() => {
		if (done.current || list.kind !== "ready" || list.rows.length > 0 || parent === undefined) return;
		const pending = readPending();
		if (pending === null || parent !== pending.parent) return;
		// Session IDs are UUIDv7, whose first 48 bits are the creation time. Do not tag an older chat
		// just because it was opened while the start-screen switch happened to be armed.
		const match = /^([0-9a-f]{8})-([0-9a-f]{4})-7/i.exec(session);
		if (match === null || Number.parseInt(`${match[1]}${match[2]}`, 16) < pending.at) return;
		done.current = true;
		clearPending();
		action.run((ctx) => makeIn(session, Tag, { name: "Temporary chat", input: {} }, ctx));
	}, [list, parent, session, makeIn, action]);

	return null;
}
