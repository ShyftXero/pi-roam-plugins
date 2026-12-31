# System Terminal

A [Pi Roam](https://github.com/earendil-works/pi) plugin: a terminal for the Pi's owner, opened from the coding sidebar,
that doesn't belong to the chat you are in.

![The terminal in use while its session is in the Hidden list](../../docs/system-terminal.png)

## What it needs

- **Webterm** (`rcarmo.webterm`, from [rcarmo/pi-roam-plugins](https://github.com/rcarmo/pi-roam-plugins)), turned on.
- **A Pi Roam with the `Hidden` mark**, which no release has yet:
  [the change for main](https://github.com/earendil-works/pi/compare/main...ShyftXero:pi:feat/coding-rail-seams),
  [for 1.12.0](https://github.com/ShyftXero/pi/tree/port/1.12.0-rail-seams). A terminal needs a session to run in, and this
  keeps that session out of the sidebar.
- [Hidden sessions](../hidden/), to list that session under Hidden. Without it the
  session stays in the sidebar.

Only the owner can open it, but it is a real shell on the Pi's machine, with the rights of the user Pi Roam runs as.

## How it works

Owner-only full-width **System Terminal** button in the Coding rail, immediately above PowerToys System meters when present, and above the footer otherwise. The collapsed icon rail retains an icon. Opens Webterm in a global dialog without navigating or using the current conversation. First use creates a dedicated private backing session automatically so the existing Webterm permissions and kept PTYs work. The launcher starts no shell or model turn. Use Ghostty New to start a shell; close the dialog to leave it running. The backing session pointer is stored in this Pi's data directory. Webterm owns lifetime and records, and a host restart can stop shells.

Drag the title to move the window. Drag its lower-right grip to resize. Focus either handle and use the arrow keys for fine adjustments (Shift for larger steps). The square button or a double-click on the title maximizes the window; Restore returns it to the previous floating bounds. On phones the window stays inside the visible area as the keyboard opens or the device rotates. Webterm fits its existing pane to the new dimensions and forwards changed columns and rows to the active PTY through its normal driver connection. Moving the window alone does not change the terminal size.
