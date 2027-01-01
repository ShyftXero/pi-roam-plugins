# Pi Roam plugins

Plugins for [Pi Roam](https://github.com/earendil-works/pi).

| Plugin | What it does | Needs |
|---|---|---|
| [Hidden sessions](plugins/hidden/) `lotek.hidden` | Hide a session from the coding sidebar without archiving it | a patched Pi Roam |
| [System Terminal](plugins/system-terminal/) `lotek.systemterminal` | An owner-only terminal from the sidebar, apart from the current chat | a patched Pi Roam, `rcarmo.webterm` |
| [Ephemeral Chats](plugins/ephemeral/) `ephemeral` | Temporary chats that archive themselves when idle (after an hour by default) and are **deleted for good** 10 days later | |
| [Goal Dock](plugins/goal-dock/) `lotek.goaldock` | The current goal's controls above the composer | `rcarmo.goals`, `rcarmo.plan` |

The patch is in [Hidden sessions](plugins/hidden/); the `rcarmo` plugins are in
[rcarmo/pi-roam-plugins](https://github.com/rcarmo/pi-roam-plugins).

![A terminal in use while its session is in the Hidden list](docs/system-terminal.png)

## Install

```sh
pi-roam plugin install git:github.com/ShyftXero/pi-roam-plugins
pi-roam plugin on ephemeral    # each plugin starts off: turn on the ones you want
```

MIT. Goal Dock contains declarations from rcarmo/pi-roam-plugins, also MIT
([licence](plugins/goal-dock/UPSTREAM-LICENSE.txt)).
