# Hidden sessions for Pi Roam

A [Pi Roam](https://github.com/earendil-works/pi) plugin that keeps a session out of the coding sidebar without archiving
it. A session's row menu gets **Hide** and **Unhide**, and a **Hidden** list above Archive shows what you hid. A hidden
session keeps running. It also leaves Pinned, and goes back there when you unhide it.

## It doesn't run on a released Pi Roam yet

It needs a small change to Pi Roam's `pi.coding` plugin, which is not upstream:

- `CodingRailExclusions`: a registry of predicates that keep session rows out of the sidebar's tree.
- A `marks` argument for `RailAction.run`, so a plugin's menu item can set the reader's own marks.
- The `Hidden` mark in the plugin's contract. It is in core because Pinned filters by it on the server.

The change: [for main](https://github.com/earendil-works/pi/compare/main...ShyftXero:pi:feat/coding-rail-seams),
[for 1.12.0](https://github.com/ShyftXero/pi/tree/port/1.12.0-rail-seams).

With a Pi Roam built from one of those branches, clone this repository and run `pi-roam plugin install <folder>`.

## Known gaps

- The Hidden list closes again on a page reload.
- After Hide or Unhide, keyboard focus isn't moved to the row's new place.
- English only.
- Tested in Chromium at desktop and phone size, not in Safari.
