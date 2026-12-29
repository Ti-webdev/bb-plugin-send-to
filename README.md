# Send To

Write a follow-up in an existing BB thread, then open the menu next to Send. Each action sends your text, mentions and attachments without posting them in the original thread.

- **Send to new thread** starts a conversation in the same project with a link back to the original thread.
- **Send to fork** branches the conversation with its history up to the fork point.
- **Send to new side chat** opens a fresh side chat and sends your draft immediately, without another press of Enter.

Default shortcuts: `Cmd/Ctrl+Alt+Enter` for a new thread, `Cmd/Ctrl+Alt+Shift+Enter` for a fork.

## Screenshots

![Send menu with options for a new thread, fork or side chat](./screenshots/send-to-menu.png)

![A side chat answering a follow-up beside the original thread](./screenshots/send-to-side-chat.png)

## Requirements and limits

Requires BB 0.52+ with plugin SDK 0.6.255+. Forks and side chats require provider support for forking. Enable BB's built-in Side chat plugin to use the side panel. For an active OMP thread, Send To reads BB events to find the last completed turn's reply. If it can't find one, it keeps your draft. BB may reject a fork if the journal changes during copying or the reply cannot be uniquely matched.

The plugin sends drafts through BB to your configured agent. It has no separate service, account, or fee. Your provider's usual charges apply.

## Local development

Run `npm ci`, `npx tsc --noEmit`, `bun test send.test.js`, then `bb plugin build`. Install locally with `bb plugin install .`.
