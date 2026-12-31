# Changes

## [0.2.0]

Move the Goal chip into the conversation tray: the line of Roam's Subagents summary above the composer. `useTraySlot` (tray.ts) lets further items join it. The popup stays within the room above the chip. When Roam's dock line can't be found (a renamed or restructured build), the chip falls back to its old place just above the composer input instead of disappearing, and returns to the tray once the line is back.

## [0.1.0]

Add the Goal chip and native session controls.
