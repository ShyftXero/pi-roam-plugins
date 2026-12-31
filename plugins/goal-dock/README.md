# Goal Dock

Needs `rcarmo.goals` and `rcarmo.plan` from [rcarmo/pi-roam-plugins](https://github.com/rcarmo/pi-roam-plugins), turned on.

An add-on for Roam 1.12 and `rcarmo.goals`. The official bundle remains the source of Goals and its data. The chip renders only for a saved non-stopped goal. Pause, resume and abandon are native SessionGoal RPCs, not chat or model requests. Resume is offered for paused or blocked goals, not a budget stop. Abandon confirms and uses the existing stop operation; the history is retained and work already queued may finish. The control never changes a budget.

The popup and the native Goals pane also show one shared completion checklist backed by `rcarmo.plan`. People can add, remove, and check items in the UI; agents use the Plan tools for the same record. Existing plan content stays untouched until explicitly edited. Use the native Goals **Edit** form to change the objective, rubric, or budget; changing the checklist alone does not restart the goal. Goals may stop after all adopted Plan steps are complete.

The public Goals 0.2.9 wire declaration is copied under its MIT license from commit 3584135, not loaded from the volatile installed checkout. Keep wire compatibility under test on upgrades. Roam 1.12 has only a footer extension slot; the footer part uses it to find its own composer and the dock line above it.

## Conversation tray

The chip lives in the conversation tray (`tray.ts`): the line above the composer where Roam shows the Subagents summary. With subagents, tray items follow the Subagents chip inside its bar; without, the tray stands alone at the same place. The tray carries Roam's `data-subagents-bar` mark so Roam and PowerToys keep the dock line shown. To add an item, call `useTraySlot(place, active)` with an element inside the composer (a footer `composerPart` works) and portal an Elanor soft chip into the slot it returns; items appear in mount order. If Roam renames `dockLine` or `dockStart`, items fall back to a row just above the composer input (the plugin's home before the tray) rather than disappearing; they return to the tray once the line is found again. The portal only ever lands inside the item's own composer, never a global query, and never replaces the composer or Subagents UI.

## Test

`test/goal-page.test.ts` needs `RCARMO_SOURCE`, a checkout of rcarmo/pi-roam-plugins; without it the test is skipped.
