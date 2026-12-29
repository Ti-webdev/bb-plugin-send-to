## Choose where your draft goes

Type a follow-up in an existing thread and open the [menu next to Send](https://github.com/Ti-webdev/bb-plugin-send-to/blob/main/screenshots/send-to-menu.png). Choose where to send it instead of adding it to the current conversation.

- **Send to new thread** starts a separate conversation in the same project and adds a link to the source thread. Shortcut: `Cmd/Ctrl+Alt+Enter`.
- **Send to fork** keeps the conversation history up to the branch point. Shortcut: `Cmd/Ctrl+Alt+Shift+Enter`.
- **Send to new side chat** opens a fresh conversation in the [side panel](https://github.com/Ti-webdev/bb-plugin-send-to/blob/main/screenshots/send-to-side-chat.png) and sends your question immediately. The main thread stays open.

If you edit the draft while the message is being sent, your edits stay in the composer.

## Requirements and privacy

Requires BB 0.52+ and plugin SDK 0.6.255+. Forks and side chats require a provider that supports forking. Side chats also require the built-in Side chat plugin. While OMP is busy, Send To branches from the last completed turn. If there is no completed reply, the draft stays in place.

Send To reads thread events in BB and sends drafts through your configured agent. It needs no separate account or paid service. Your usual provider charges apply.
