# Trying it out

What of the [Initiative](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1)'s
"Done when" list was tried on a running server, with what, and the steps for
what only the family can try: real Claude, and their own server.

**The Assistant point is built and tested, but not proven with real Claude.**
That waits for you: follow the steps below once a beta with this work is
installed. The Initiative may show as Done before then.

**Not tried yet, on 2026-12-26:**

- real Claude, on the web, on a phone or on a computer;
- a real Home Assistant, which belongs to
  [its own Initiative](/work/initiatives/c06b81d0-1293-4c4a-9efd-4f8f1e3f08d7);
- a real AI provider: neither Claude, nor OpenAI, nor a model at home;
- a real Raspberry Pi;
- the corrected nginx example in a real nginx.

## What was tried

On 2026-12-26, on the built server on x64 with a made-up family. The other
sides were scripts from [`tools/load`](../../tools/load/README.md), so this
shows that the server keeps to its own docs, not that Claude or Home Assistant
get along with it.

| Done when | Tried with a script | Left to try |
|---|---|---|
| **Assistant** | Registered itself, signed in with OAuth as a member, and used `add_event`, `add_task`, `add_shopping_items`, `add_note`, `find` and `list_tasks`. The task shows it was added through the assistant | [Real Claude](#2-real-claude) in all three places |
| **Ready for Home Assistant** | `home-assistant-check` read events, lists and tasks, and followed 34 live events, 3 of them caught up after a lost connection. A notification and a task sent twice each came once, the task under the connection's name. Left home, everyone out, got home and someone home all arrived; these events have since [ended](home-assistant.md#home-or-away), and the two that replace them are still to be tried. Chat, a delete and an ability it lacks were refused | The integration in a real Home Assistant |
| **Webhooks** | 30 events, with the server killed (`SIGKILL`) after 3 had arrived. All 30 had arrived once it was back, one of them twice, each with a good signature | [Your own receiver](#4-a-webhook) |
| **AI provider** and **"Just say it"** | An OpenAI-compatible stand-in was connected and answered sentences | [A real provider](#5-just-say-it) |
| **Control** | The list showed each connection as used. The assistant answered 401 as soon as it was ended | [Ending real Claude](#2-real-claude) |
| **A 2 GB Raspberry Pi** | [The memory with everything connected](../architecture/decisions/0019-memory-baseline.md#everything-connected-measured-on-the-built-server), not on a Pi | The same load on a real Pi |

## What you need

- **A server with this work in it.** Until the Initiative is released, no
  installed version has it. **Settings › Integrations** shows once yours does.
- **For Claude on the web and phone:** an address open to the internet, which
  [step 1](#1-your-address) checks, and your own Claude account. The free plan is enough.
- **For Claude Code:** a computer that reaches the server over `https://`.
- **For a real provider:** a key with credit, or a computer with a model.

Back up first ([how](../guides/backups-and-restore.md)), as this adds real items.
You can delete them afterwards.

## The steps

Tick each one off. If one fails, note the time, what Claude or the screen said,
and the server's log lines of that minute. Never copy a token or a key into a
note.

### 1. Your address

Claude on the web and phone calls your server from the internet, so check the
address from outside your home first. It isn't known yet whether your server has
one.

- [ ] On a phone, turn off Wi-Fi and any VPN, Tailscale included. Open your
      address, such as `https://home.example.org`. The padlock and the
      NotHomeAlone sign-in page show.

If it doesn't open, or the address ends in `.ts.net` and opens only with
Tailscale on:

- Set up a public address with [the Caddy guide](../guides/reach-it-with-a-domain-caddy.md).
- A private [Tailscale](../guides/reach-it-with-tailscale.md) address isn't
  enough for Claude on the web or phone. It would need Tailscale Funnel, which
  that guide [leaves out](../guides/reach-it-with-tailscale.md#left-out-funnel).
  Claude Code on a computer in your tailnet still works.

### 2. Real Claude

Connect Claude on the web with [the guide](../guides/connect-claude.md), ticking
Calendar, Tasks, Shopping list and Notes. Then:

- [ ] The page named Claude and said it sends you back to `claude.ai`.
- [ ] You got a notification that it was connected.
- [ ] "What's on in our family this week?" answers with your real events.
- [ ] "Add milk to the shopping list, a task to water the plants, a dentist
      appointment on Friday at 17:00, and a note called Test." All four are in
      NotHomeAlone, and the time is right.
- [ ] Each shows **Added by** you **through Claude**.
- [ ] "Move the dentist to 18:00." It moved, and shows who changed it.
- [ ] "Delete the dentist appointment." Claude says it can't.
- [ ] "What did we write in chat today?" Claude can't see it, as Chat isn't
      ticked.
- [ ] On your **phone**, in the Claude app with the same account: it finds the
      dentist and adds one more item.
- [ ] On a **computer**, with Claude Code: connect it, ask for this week's events
      and add an item.
- [ ] The next day, Claude still works without signing in again.
- [ ] **Settings › Integrations** lists both, with when they were last used. End
      one there: it stops at the next question, and the other still works.

### 3. The Home Assistant connection

Make a connection with every ability
([guide](../guides/connect-home-assistant-or-a-script.md)). On a computer with
the repository, run
[`home-assistant-check`](../../tools/load/README.md#checking-a-connection-as-home-assistant-uses-it)
with `--notify --create-task`.

- [ ] Every line says `ok`, and you saw the notification once and the task once.
- [ ] Add a shopping item while it runs: it prints
      `shopping-list.item-added: read`. This also shows that live updates pass
      your proxy.
- [ ] With your home ticked for connections and your yes given, leave home and come
      back while it runs (`--duration 60m`): it prints both. Until the
      [phone sends for connections](/tasks/23fed896-1b02-40f7-8bb5-783da871286f),
      share your location with someone, so that your phone sends it.

### 4. A webhook

Run the small receiver from [the guide](../guides/receive-a-webhook.md).

- [ ] **Send a test** arrives.
- [ ] Stop the receiver, buy an item on a list and restart the server. Start the
      receiver again within a few minutes: the event arrives by itself, at most
      about 5 minutes later.

### 5. "Just say it"

Connect a provider with [the guide](../guides/connect-an-ai-provider.md).

- [ ] **Test** passes.
- [ ] "dentist Friday at 5, buy milk, remind" and a member's name "about the
      bins" gives an event, a shopping item and a task, and nothing is added
      before you confirm.
- [ ] The same in Polish.

### 6. A real Pi

- [ ] With all of it connected for a day, `systemctl status nothomealone` shows
      memory well under 600 MB.
- [ ] Still to run, by whoever works on the server: `tools/load` on a 2 GB Pi,
      with and without a heap cap
      ([what it must cover](../architecture/decisions/0019-memory-baseline.md#a-heap-cap-considered-and-not-set)).
