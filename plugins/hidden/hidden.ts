// Hidden sessions, as an extension. The mark itself (`pi.coding.hidden`) is core and public (`/v1/coding`), so this
// plugin rides it rather than re-declaring it: it adds only the Selection the Hidden rail section lists. Setting the
// mark is done in a component (see `rail-hidden.tsx`) through `MyMarks`, like `system-terminal` does.
import { marked } from "@earendil-works/pi-roam/v1";
import { Hidden } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { hiddenPlugin } from "./plugin.ts";

export { Hidden };

/** The sessions anywhere below a workspace the person hid, newest activity first. */
export const HiddenSessions = hiddenPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: marked(Hidden, true),
	sort: [{ by: "touchedAt", dir: "desc" }],
});
