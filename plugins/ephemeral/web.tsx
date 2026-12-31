// The ephemeral-chats plugin on the page: the seeded board's face, the per-session tag's face, the temporary-chat
// banner in every session's header, and the plugin's texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { composerPart, SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { Banner, GhostIcon, TagFace } from "./banner.tsx";
import { Board, Tag, TagView } from "./contract.ts";
import { messages } from "./messages.ts";
import { ephemeralPlugin } from "./plugin.ts";
import { NewTemporaryChat } from "./rail.tsx";
import { ArchiveDelaySettings, SETTINGS_READ } from "./settings.tsx";
import { ComposerToggle, EphemeralIntent } from "./toggle.tsx";

const TAG_READ = ["ttlMs", "createdAt"] as const;

export default defineFacet((_host, self) => {
	thingPage(self, Board, {
		title: messages.message("boardTitle"),
		icon: GhostIcon,
		configuration: true,
		views: [],
		settings: { component: ArchiveDelaySettings, read: SETTINGS_READ },
	});

	thingPage(self, Tag, {
		title: messages.message("tagTitle"),
		icon: GhostIcon,
		views: [{ id: TagView, title: messages.message("view"), area: "main", component: TagFace, read: TAG_READ }],
	});

	self.contribute(SessionParts, [
		{ slot: "header", part: ephemeralPlugin.id("banner"), component: Banner },
		{ slot: "header", part: ephemeralPlugin.id("intent"), component: EphemeralIntent },
	]);
	composerPart(self, { slot: "controls", part: ephemeralPlugin.id("toggle"), component: ComposerToggle });
	self.contribute(CodingRailSections, [
		{ slot: "header", part: ephemeralPlugin.id("new-temporary"), order: 1, component: NewTemporaryChat },
	]);
	self.contribute(Translations, messages.translations);
});
