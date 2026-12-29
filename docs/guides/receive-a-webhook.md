# Receive a webhook

For an admin with a service or a script of their own that should be told when
something happens, such as a task being done. NotHomeAlone calls its address,
and signs each call so the other side can check where it came from.

For Home Assistant, [a connection](connect-home-assistant-or-a-script.md) is the
better way: its own webhook trigger checks no signature.

## 1. Make the webhook

In **Settings › Integrations**, under **Webhooks**, press **New webhook**:

1. Give it a **name** and the **address** to call.
   - On the internet, it starts with `https://`.
   - In your home, tick **This address is in my home network**. It may then start
     with `http://`, such as `http://192.168.1.30:8080/nothomealone`.
   - For a service on the server itself, use the server's address in your home
     network, not `localhost` or `127.0.0.1`.
2. Tick **What it is told about**.
3. Press **Make the webhook** and copy the **signing secret**. You won't see it
   again.

Once the other side runs, open the webhook and press **Send a test**.

**Someone arrives at a place** and **Someone leaves a place** tell only of the places
a Parent ticked for connections, and of the members who allow it. Each names a
`memberId` and a `placeId`. Don't lock up or set an alarm on them alone: someone else
may still be there.

**The events about who is home have ended.** A webhook that had them gets none of
them any more. Admins are told which ones: choose their events again, then change the
other side to read the new ones
([what ended](../integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user)).

## 2. What arrives

A `POST` with a small JSON body:

```json
{
  "type": "tasks.task-done",
  "timestamp": "2027-01-01T17:05:00Z",
  "data": { "familyId": "…", "taskId": "…", "read": "/api/v1/tasks/…" }
}
```

It never holds a title or a text. To learn which task it was, read the path in
`read` with the token of
[a connection](connect-home-assistant-or-a-script.md). To only know that
something happened, you need no token.

## 3. Check the signature

Three headers come with it: `webhook-id`, `webhook-timestamp` and
`webhook-signature`. This is the
[Standard Webhooks](https://www.standardwebhooks.com/) form, so its ready
libraries for many languages work with the secret as it is. To do it yourself:

1. Join `webhook-id`, `webhook-timestamp` and the body **exactly as it arrived**,
   with a dot between them.
2. Take the part of the secret after `whsec_` and decode it from base64: that is
   the key.
3. Work out the HMAC-SHA256 of the joined text, in base64.
4. Accept the call if `webhook-signature` holds it after `v1,`. There can be two
   signatures with a space between them, in the day after a new secret is made.
5. Refuse a timestamp more than 5 minutes off, so nobody can send an old call
   again.

A whole receiver, for Node 24 with nothing to install. Save it as
`receiver.mjs`:

```js
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";

const key = Buffer.from(process.env.WEBHOOK_SECRET.replace("whsec_", ""), "base64");
const seen = new Set();

function isGenuine(headers, body) {
  const id = headers["webhook-id"];
  const timestamp = headers["webhook-timestamp"];
  const ageInSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!(ageInSeconds <= 300)) return false;

  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return String(headers["webhook-signature"]).split(" ").some((signature) => {
    const [version, value = ""] = signature.split(",");
    const given = Buffer.from(value, "base64");
    return version === "v1" && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

createServer(async (request, response) => {
  const body = await text(request);
  if (!isGenuine(request.headers, body)) {
    response.writeHead(401).end();
    return;
  }
  response.writeHead(204).end();

  const id = request.headers["webhook-id"];
  if (seen.has(id)) return; // The same event, sent again.
  seen.add(id);
  const event = JSON.parse(body);
  console.log(event.type, event.data);
}).listen(8080);
```

```sh
read -rs WEBHOOK_SECRET && export WEBHOOK_SECRET    # paste the signing secret
node receiver.mjs
```

Then press **Send a test**: it prints `webhooks.test`. This small one forgets the
ids it has seen when it restarts; keep them somewhere if a repeat would do harm.

## Good to know

- **Answer within 10 seconds** with 200 or another 2xx, and do slow work after
  that. A redirect isn't followed.
- **None is lost** when either side restarts. A call that fails is tried 8 times
  in about 2 days. An event about arriving at a place or leaving one is tried for
  only 10 minutes, as a late one would mislead.
- **The same event can come twice**, and events can come out of order. Skip a
  `webhook-id` you have seen.
- **After 5 days of failing** the webhook is switched off and admins are told.
  Fix the other side and press **Switch it on**. It starts with new events.
- Answering **410** switches it off at once.

## When it doesn't work

The webhook's page shows the last calls and what each was answered.

| What you see | What to do |
|---|---|
| **The address couldn't be reached** | Check that the other side runs, and that a firewall lets the server in |
| **The address leads where this webhook may not go** | Tick **This address is in my home network**, or untick it for one on the internet |
| **The address answered 401** | Check the secret, and that the clocks of both sides are right. Check the signature on the body as it arrived, before anything reads it as JSON |
| **The address didn't answer in 10 seconds** | Answer first, then do the work |

## Reference

- [Webhooks](../integrations/webhooks.md): every event, address and retry rule.
