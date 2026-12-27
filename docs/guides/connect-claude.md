# Connect Claude

For a member who wants to ask Claude what is on this week, or have it add an
event, a task, shopping or a note. Another assistant that speaks MCP connects
the same way. Claude's own screens may change; the steps below follow
Anthropic's help pages of December 2026.

## What address it needs

| Where you use Claude | What the server needs |
|---|---|
| On the web, on the phone, in the desktop app | An address open to the internet, as Claude calls it from Anthropic's servers: `https://` on port 443, with an IPv4 `A` record. [Caddy with a domain](reach-it-with-a-domain-caddy.md) gives you that. |
| Claude Code, or another app on a computer | An `https://` address that this computer reaches. [Tailscale](reach-it-with-tailscale.md) is enough. |

A server only on Tailscale can't be used from Claude on the web, on the phone or
in the desktop app. **Account › Assistants** tells you when it sees that the
address can't work.

## 1. Allow assistants (an admin, once)

In **Settings › Integrations**, under **Assistants**:

1. Turn on **Members can connect an assistant**.
2. Check **What an assistant may be offered**. Calendar, Tasks, Shopping list
   and Notes are on. Chat, Documents and Location stay off until you add them.

A Child can't connect an assistant.

## 2. Copy your address

Open **Account › Assistants** and press **Copy the address**. It is your own
address with `/mcp` at the end, such as `https://home.example.org/mcp`.

## 3. Add it to Claude

### On the web, then on your phone

1. On claude.ai, open the settings and find **Connectors**.
2. Press **+ Add**, then **Add custom connector**.
3. Paste the address and press **Continue**. Check the name.
4. If it asks how to sign in, choose **OAuth**, with **Claude's OAuth client
   (CIMD)** or **Automatic registration (DCR)**. Both work.
5. Add it and connect. NotHomeAlone opens: go on with
   [step 4](#4-say-yes-in-nothomealone).

It then works in Claude's phone and desktop apps too, with the same Claude
account. A free Claude account has room for one custom connector. On a Team or
Enterprise plan, an owner adds it first and each member then signs in.

### In Claude Code

```sh
claude mcp add --transport http nothomealone https://home.example.org/mcp
```

Then type `/mcp` in Claude Code, choose `nothomealone` and sign in. Your browser
opens NotHomeAlone.

## 4. Say yes in NotHomeAlone

The page asks **Connect Claude to your account?**

1. Sign in, if you aren't yet, and check that it is your account.
2. Check the address under **Sends you back to**. For Claude on the web it is
   `claude.ai`; for Claude Code it is an app on this computer. If you didn't
   start this yourself, close the page.
3. Tick what it may use. **Outside calendars** is off, as strangers can write in
   them.
4. Press **Allow**. You get a notification that it was connected.

## 5. Try it

- "What's on in our family this week?"
- "Add milk and bread to the shopping list."
- "Add a dentist appointment on Friday at 17:00."

What it adds shows **Added by** you **through Claude**.

## What it can and can't do

- It acts as you. It sees what you see in the modules you ticked, **your private
  items included**.
- It can't delete, post in chat or share something private, and it never learns
  where anyone is from Location.
- What it reads goes to its maker, Anthropic for Claude.

**Keep Claude's own question before each change on.** An event or a message can
hold text written to mislead an assistant. If Claude is also connected to other
things, such as your email, such text could lead it to pass on what it read
here.

## Change or end it

**Account › Assistants** lists yours: change what is ticked, or press **End**. It
stops working at once and what it added stays. An admin can end any of them in
**Settings › Integrations**, but never sees what they read or did. One not used
for 90 days ends by itself.

## When it doesn't work

| What you see | What to do |
|---|---|
| Claude can't reach the server | Open the address without `/mcp` on a phone with Wi-Fi and Tailscale off. If it doesn't open, the server isn't on the internet: see [the Caddy guide](reach-it-with-a-domain-caddy.md). Check too that the name has an `A` record, not only `AAAA`. |
| It opens on the phone, but Claude still can't reach it | A firewall or a proxy may be blocking Anthropic's servers. The address must also not redirect to another host. |
| **Assistants aren't allowed yet** | An admin does [step 1](#1-allow-assistants-an-admin-once). |
| **This link doesn't work** | Start again from Claude. |
| Claude says it has to sign in again | The connection was ended, or not used for 90 days. Connect it again. |
| Claude doesn't see a module | Tick it in **Account › Assistants**. If it isn't there, an admin has to offer it. |

## Reference

- [Assistants](../integrations/assistants.md): every action, the limits and the
  sign-in in full.
- Anthropic's help:
  [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).
