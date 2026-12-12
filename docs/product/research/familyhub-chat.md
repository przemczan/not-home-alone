# familyhub.pl: chat

familyhub.pl's "Family Chat" ("Czat rodzinny"): one live conversation per
family plus optional themed rooms, with photos, replies, reactions, mentions,
pins and optional PIN-based encryption. Photos are the only files it shares.
Facts only, as seen on 2026-12-12; how they were gathered is in the [overview](familyhub-overview.md#how-this-was-gathered).

## Screens

- **Chat** (`/chat`): a room bar ("General" plus the family's rooms, "New
  Room"), the message list with "Load older messages", a "Pinned Messages"
  panel, a typing line ("{name} is typing..."), and the message box: "Type a
  message... Use @ to mention someone", a photo button and send ([code],
  [texts]).
- **Message actions:** "Reply", reactions, "Edit", "Delete", "Pin" / "Unpin";
  an edited message shows "edited" ([code]).
- **Create / edit room** dialog: "Room Name" ("e.g. Vacation Planning"),
  "Description (optional)"; "Delete Room" warns "All messages will be
  permanently deleted." ([code]).
- **Encryption** panel (lock icon): "Enable Encryption", "Enter PIN to
  unlock", "Join Family Encryption"; asks to "Trust this device first" in
  Settings › Privacy › Trusted Devices ([code], [faq]).
- **Empty state:** "No messages yet. Be the first to send a message to your
  family!" ([code]).

## Main flows

1. **Send a message:** type › send. It appears live for everyone in the room
   ([code]).
2. **Mention:** type `@` and pick a member ([code]).
3. **Send photos:** pick up to 5 images, each under 10 MB, images only;
   optionally add text › send. Shown in the message as a gallery ([code]).
4. **Reply:** "Reply" on a message › the new message quotes it ([code]).
5. **React:** pick one of 24 emoji; tap again to remove ([code]).
6. **Edit / delete own message:** edit marks it "edited"; delete hides it
   from everyone ([code]).
7. **Pin:** "Pin" adds it to "Pinned Messages" with who pinned it and when
   ([code]).
8. **Rooms:** "New Room" › name, description › "Create"; edit or delete it
   later. "General" is the family's default room ([code]).
9. **Share from another module:** "Send to chat" on a shopping list, task or
   event opens chat with a ready message (title, details, a link back) to edit
   and send ([code], [texts]).
10. **Encryption:** create a personal 4-digit PIN › enable for the family.
    Messages are then encrypted (AES-256-GCM) before they are stored. Others
    "Join Family Encryption" with their own PIN; the PIN is the same on every
    device; repeated wrong PINs lock it for some seconds. Resetting the PIN
    makes older encrypted messages unreadable ([faq], [code]).
11. **Offline:** a message written offline is kept and sent later ([config]).

## Data fields

- **Message:** family, room (none for "General"), author, text, encrypted
  text, encrypted (yes/no), reply to, photo links, reactions, edited (yes/no),
  pinned, pinned at, pinned by, created, updated, deleted at ([code]).
- **Room:** family, name, description, created by, default (yes/no) ([code]).
- **Photos** are stored as files in the family's chat storage ([code]).
- Messages load 100 at a time, oldest at the top ([code]).

## Sharing and who sees what

- Every member with chat access sees "General" and every room of the family;
  no private room or direct message between two members was seen ([code]).
- Per-member rights: "Can view chat", "Can send messages", "Can edit own
  messages", "Can delete own messages", "Can delete others' messages",
  "Can create chat rooms" ([texts]).
- With encryption on, only members who joined with their PIN read the
  messages ([faq], [code]).

## Notifications

- New message: "💬 New Message" or "💬 {room}", with "{name}: {message}"
  ([texts]).
- Reaction to one's message: "{name} reacted {emoji} to your message"
  ([texts]).
- Settings: "Chat Messages" and "Mentions" switches, global and per family;
  quiet hours ([texts]).

## Mobile vs web

- One screen for both. Push notifications need the installed app on iOS
  ([install]).

## Limits

- In the current free mode rooms, reactions and pins are open to all. In the
  paid mode (off now) they were "Ultimate" features ([config]).

## Not seen

- Sharing files other than images (documents, video, voice).
- Search in messages; read receipts.
- What exactly a deleted message shows to others.
- Whether a mention notifies differently from a plain message.

## Sources

[code]: https://familyhub.pl/assets/Chat-B7-EnLtD.js
[faq]: https://familyhub.pl/faq
[install]: https://familyhub.pl/install
[texts]: https://familyhub.pl/assets/index-CV00lGSe.js
[config]: https://familyhub.pl/assets/index-CV00lGSe.js

- [Chat screen code][code], `/chat`, fetched 2026-12-12.
- [FAQ][faq]: "Security & Encryption" answers.
- [Install][install]: push notifications on iOS.
- [App code and texts][texts]: texts, share messages, offline queue, plan
  limits.
