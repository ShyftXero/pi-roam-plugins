// The Hidden rail section (`CodingRailSections`): one fold, closed until the person opens it, over the sessions they hid
// anywhere below the rail's root (`HiddenSessions`), a page at a time. Each is a `RailRowView`, so it opens and has the
// row menu with Unhide (`web.tsx`). Nothing at all while none is hidden.
import { Button, SideNavigation } from "@earendil-works/elanor-react";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	ErrorLine,
	KeyboardArrowDownIcon,
	useAction,
	useMessages,
	useSelection,
	VisibilityOffIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type RailModel, RailRowView } from "@earendil-works/pi-roam/v1/web/coding";
import { useState } from "react";
import { HiddenSessions } from "./hidden.ts";
import { messages } from "./messages.ts";
import styles from "./rail-hidden.module.css";

/** The Hidden section, or nothing (see the file's head). */
export function HiddenSection({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const hidden = useSelection(HiddenSessions, { workspace: root, screen: CodingApp });
	// A guest can reach a session through an inert root but cannot list the Selection there.
	if (hidden.kind === "loading" || hidden.kind === "unavailable") return null;
	if (hidden.kind === "ready" && hidden.rows.length === 0) return null;
	return (
		<div data-lotek-hidden={open ? "open" : "folded"}>
			<Button
				aria-expanded={open}
				className={styles.fold}
				data-lotek-hidden-fold=""
				hierarchy="tertiary"
				onClick={() => setOpen(!open)}
			>
				<span aria-hidden className={styles.icon}>
					<VisibilityOffIcon />
				</span>
				<span>{t("hidden")}</span>
				<span aria-hidden className={`${styles.icon} ${styles.chevron}`}>
					<KeyboardArrowDownIcon />
				</span>
			</Button>
			{!open ? null : hidden.kind === "failed" ? (
				<ErrorLine text={hidden.error} />
			) : (
				<SideNavigation.Root>
					<SideNavigation.List>
						{hidden.rows.map((row) => (
							<SideNavigation.Item key={row.row} data-lotek-hidden-item={row.row}>
								<RailRowView
									model={model}
									row={{
										kind: "workspace",
										workspace: row.row,
										workspaceKind: row.kind,
										name: row.name,
										path: [row.parent, row.row],
										presence: {
											kind: "present",
											touchedAt: row.touchedAt,
											attention: row.attention,
											summary: row.summary,
											marks: row.marks,
										},
										// A Selection's row says nothing of the place's own access.
										access: undefined,
									}}
								/>
							</SideNavigation.Item>
						))}
						{hidden.moreAfter ? <More more={hidden.more} /> : null}
					</SideNavigation.List>
				</SideNavigation.Root>
			)}
		</div>
	);
}

/** The next page of hidden sessions, with its refusal. */
function More({ more }: { readonly more: (ctx: Context) => Promise<null> }) {
	const { t } = useMessages(messages);
	const action = useAction();
	return (
		<SideNavigation.Item>
			<Button
				className={styles.more}
				data-lotek-hidden-more=""
				hierarchy="tertiary"
				onClick={() => action.run(more)}
			>
				{t("more")}
			</Button>
			<ErrorLine text={action.error} />
		</SideNavigation.Item>
	);
}
