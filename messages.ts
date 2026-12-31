// The plugin's texts (writing-plugins.md). English is the source; other catalogs follow.
import { hiddenPlugin } from "./plugin.ts";

/** The plugin's message catalog. */
export const messages = hiddenPlugin.messages({
	en: {
		hidden: "Hidden",
		hide: "Hide",
		unhide: "Unhide",
		more: "Load more",
	},
});
