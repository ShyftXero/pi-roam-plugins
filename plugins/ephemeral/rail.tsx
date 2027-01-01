// A "New temporary chat" action in the coding rail, directly under "+ New" (a `CodingRailSections` header entry, which
// renders as a tertiary button like Search). It arms the burner intent and opens the place's new-chat screen; the first
// message makes the session and `EphemeralIntent` marks it (see toggle.tsx).
import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { GhostIcon } from "./banner.tsx";
import { messages } from "./messages.ts";
import { armBurnerIntent } from "./toggle.tsx";

export function NewTemporaryChat({ root }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const links = useLinks();
	const { t } = useMessages(messages);
	return (
		<Button
			hierarchy="tertiary"
			iconStart={<GhostIcon />}
			onClick={() => {
				armBurnerIntent(root);
				links.open({ kind: "workspace", workspace: root });
			}}
			data-ephemeral-new=""
		>
			{t("newTemporary")}
		</Button>
	);
}
