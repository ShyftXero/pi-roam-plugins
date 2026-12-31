// The plugin on the server: it serves only its Selection. The `Hidden` mark is served by core (`pi.coding`), so this
// plugin must NOT serveMarks it (a mark name has one owner).
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { HiddenSessions } from "./hidden.ts";

export default defineFacet((host) => {
	serveSelections(host, [HiddenSessions]);
});
