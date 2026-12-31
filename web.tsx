// The plugin on the page: the Hidden rail section, the Hide/Unhide row actions (through the public `marks` arg of a
// contributed `RailAction`, seam 2), and the tree exclusion (through `CodingRailExclusions`, seam 1), so a hidden
// session leaves the tree and Pinned and shows only in the Hidden section. The `Hidden` mark itself is core's public
// one (`/v1/coding`), ridden here.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Hidden } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { VisibilityIcon, VisibilityOffIcon } from "@earendil-works/pi-roam/v1/web";
import {
	CodingRailActions,
	CodingRailExclusions,
	CodingRailSections,
	type RailAction,
	type RailRow,
} from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "./messages.ts";
import { hiddenPlugin } from "./plugin.ts";
import { HiddenSection } from "./rail-hidden.tsx";

/** Whether `row` is a session (the only rows Hide/Unhide and the exclusion apply to). */
function isSession(row: RailRow): row is Extract<RailRow, { readonly kind: "workspace" }> {
	return row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
}

/** Whether the reader hid this session. */
function hiddenNow(row: RailRow): boolean {
	return isSession(row) && row.presence.kind === "present" && row.presence.marks[Hidden.name] === true;
}

/** Sets the reader's Hidden mark on a session row. */
async function setHidden(
	row: RailRow,
	value: boolean,
	ctx: Parameters<RailAction["run"]>[1],
	marks: Parameters<RailAction["run"]>[3],
): Promise<void> {
	if (!isSession(row)) return;
	await marks.set({ workspace: row.workspace, row: row.workspace, mark: Hidden.name, value }, ctx);
}

/** Hide: on a visible session. */
const hide: RailAction = {
	id: "lotek.hidden.hide",
	title: messages.message("hide"),
	order: 75,
	icon: VisibilityOffIcon,
	appliesTo: (row) => isSession(row) && !hiddenNow(row),
	run: (row, ctx, _links, marks) => setHidden(row, true, ctx, marks),
};

/** Unhide: on a hidden session (its row shows in the Hidden section). */
const unhide: RailAction = {
	id: "lotek.hidden.unhide",
	title: messages.message("unhide"),
	order: 75,
	icon: VisibilityIcon,
	appliesTo: (row) => isSession(row) && hiddenNow(row),
	run: (row, ctx, _links, marks) => setHidden(row, false, ctx, marks),
};

export default defineFacet((_host, self) => {
	self.contribute(CodingRailSections, [
		{ slot: "body", part: hiddenPlugin.id("section"), order: 85, component: HiddenSection },
	]);
	self.contribute(CodingRailActions, [hide, unhide]);
	// The tree and Pinned leave out the reader's hidden sessions (seam 1); the section lists them instead.
	self.contribute(CodingRailExclusions, [
		(row) => row.presence.kind === "present" && row.presence.marks[Hidden.name] === true,
	]);
	self.contribute(Translations, messages.translations);
});
