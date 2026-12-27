# Assistants

How a member connects an assistant such as Claude, what it may do, and how text
from outside is kept from steering it. The sources are in
[research/mcp-and-claude.md](research/mcp-and-claude.md).

## What it needs

- NotHomeAlone's MCP server is at **`{PUBLIC_ORIGIN}/mcp`**, over Streamable
  HTTP.
- **Claude on the web, on the phone and in the desktop app** connects from
  Anthropic's cloud, so the server must be on the public internet: HTTPS on
  port 443, with a public IPv4 address and no redirect to another host. A
  server only on a tailnet or the home network can't be reached that way.
- **An app on a computer**, such as Claude Code, connects from that computer,
  so it only has to reach the server. It still needs `https://`, as sign-in
  fails over plain `http://`. A tailnet address works.
- A member adds Claude's connector on the web or in the desktop app and then
  uses it on the phone too. Adding one on the phone is in beta.
- The server can't tell whether the internet can reach it. The connect screen
  shows the address and says what each app needs.

## Connecting

1. The member gives their assistant the address from Account › Assistants.
2. The assistant opens NotHomeAlone's **Connect an assistant** page. The member
   signs in as always, second factor included, and confirms with a recent
   sign-in.
3. The page names the assistant, shows the **host it sends the member back
   to**, and says that what it reads goes to the assistant's maker. An app names
   itself, so the page says the name isn't checked. When the way back is an app
   on this computer, it warns to go on only if the member started it there.
4. The member ticks modules, from those an admin allows and they can see
   themselves. Calendar, Tasks, Shopping list and Notes start ticked; Chat,
   Documents and Location don't, nor does **Outside calendars**, under Calendar.
5. **Allow** connects it. The member gets a notification that it was connected,
   so one they didn't make is noticed.

While assistants aren't allowed, or for a Child, the page says so and offers
nothing to allow.

## Signing in

OAuth 2.1 as the MCP specification asks, on the server itself
([0002](decisions/0002-assistant-sign-in.md)). Routes are in
[api.md](api.md#assistant-sign-in).

- **Registering:** by a client's own metadata address (Client ID Metadata
  Document), which Claude prefers, or by dynamic registration for apps that
  don't have one. The metadata is fetched through the platform's guarded
  outgoing GET.
- **The way back** must match a registered address exactly. For `localhost`,
  `127.0.0.1` and `[::1]` any port is allowed, as apps on a computer pick one.
- **The code** lasts 60 seconds, works once and needs PKCE with S256. A code
  used twice ends the connection it made.
- **Access token:** 1 hour. **Refresh token:** replaced at each use, and ends
  after 90 days without use; there is no other end date. The previous one is
  accepted for 60 seconds more, as an answer can get lost. Used later than
  that, it ends the connection.
- Tokens are random, stored hashed, and looked up on every call, so ending a
  connection works at once. They are bound to `/mcp` and refused by the REST
  API and the live-updates socket.
- **Limits:** registration 10 an hour per address, the token route 60 an hour
  per address and client, `/mcp` 120 calls a minute per connection. A
  registration never used is deleted after a day; one with no connection left,
  after 90 days.

## Actions

Each runs as the member, with their permission at that moment, only in a ticked
module. The member's own private items count as theirs, so the assistant sees
them; the connect page says so. An action whose module isn't ticked, is off or
hidden from the member isn't listed.

| Action | Reads or changes | Module, permission |
|---|---|---|
| `find` | Items matching words, in all ticked modules or one: title, kind, id, a short piece of text, link. At most 20 | each, view |
| `read` | One found item in full: an event, task, list, note, document's details (never its files) or chat message with the 5 before and after it | its own, view |
| `list_members` | Each member's id, name and role, to give tasks to and invite | none |
| `list_events` | Events and birthdays between two dates at most 62 days apart; outside calendars when ticked | Calendar, view |
| `list_tasks` | Open, waiting or done tasks, by whom they are given to and when due | Tasks, view |
| `list_shopping` | The lists, and what is still to buy on them | Shopping list, view |
| `add_event` | Adds an event: title, time or all day, place, description, who takes part, repeat | Calendar, edit |
| `add_task` | Adds a task: title, description, category, priority, who it's for, due date and time, steps | Tasks, edit |
| `add_shopping_items` | Adds up to 30 items to a list: name, quantity, unit, note | Shopping list, edit |
| `add_note` | Adds a private note, as every new note is | Notes, edit |
| `change_event` | Changes those fields of an event, or of one day of a repeating one | Calendar, edit |
| `change_task` | Changes those fields of an open task | Tasks, edit |
| `mark_task_done` | Marks done a task given to the member or to anyone | Tasks, view |
| `add_to_note` | Adds text, or checklist items, at the end of a note | Notes, edit |

- **New events and tasks** are shared, as any new one is, or private when the
  member asks for that.
- **It never deletes**, and has no action that amounts to it: it can't cancel an
  event, end a repeat, clear bought items, empty a title, or archive.
- It also can't share a private item, post in chat, comment, approve a chore,
  give points, or change permissions or settings. A change never empties a text.
- **A change** answers with the old values beside the new, so the member can
  have it put back. Notes also keep their version history.
- **Location** has no action of its own: `find` gives the family's places by
  name, without their position.
- **Chat:** `find` and `read` reach General and family rooms only, and only what
  members posted themselves. A message another module posts there, such as
  Location's check-in, is never found, read or shown beside another message.
  Two kinds of message still tell where someone is: what members type
  themselves, such as "I'm at the dentist" or a reply to a check-in, and
  check-ins posted before this was built that have no link to a family place,
  which can't be told from other messages.
- **Repeating events:** each day has an id of its own, and a change by it moves
  or changes that day alone. How an event repeats, and its times on every day,
  change only in the app, as that could drop days or their comments. So does a
  text for every day while some day has its own.
- **A place that is a link** to another module's item, such as a family place or a
  note, is shown and searched only when that module is ticked too. Otherwise the
  event says its place isn't shown, and an assistant can't replace it.
- **Outside calendars' events** are found from today on. Birthdays from members'
  profiles are listed by `list_events` and not found.
- **Notes and shopping:** a new item on a list is never merged with one there.
  Text added to a note goes after what it holds, as a new paragraph.
- **Tasks:** `change_task` adds steps after those there are, but not those the
  checklist ends with already, as a call may be sent again. `mark_task_done`
  refuses a task given to another member, even when the member could mark it done
  in the app.
- **Short answers:** at most 50 items, and 20,000 characters; a cut answer says
  so and how to go on.
- **Repeats:** an action that adds, called again with the same content through
  the same connection within 2 minutes, answers with the first result and adds
  nothing. MCP clients send a call again when the connection breaks.
- **Labels:** every action has a title. Those that read are marked read-only,
  those that add and `mark_task_done` as not destructive, and the two `change_`
  actions as destructive, as they replace values. Assistants use this to decide when to
  ask. NotHomeAlone doesn't rely on it.
- Each module brings its own actions through the module contract, so the MCP
  server names no module ([modules 0007](../modules/decisions/0007-no-module-dependencies.md)).

## Text from outside

A stranger's text, such as an outside calendar's event, may be written to give
an assistant orders. Marking such text helps, but no marking is certain to
stop it, so what an assistant can do is limited first:

1. **Little to gain:** it can't delete, post in chat or share something private,
   and gets nobody's whereabouts from Location, not even from
   [check-ins in chat](#actions). What it adds is seen only by the family, and
   shows what it was made through.
2. **Off to start:** outside calendars are a tick of their own, and the connect
   page says why.
3. **Marked:** answers are structured data. Text the member didn't write has
   its source beside it, `writtenBy: "outside"` with the calendar's name,
   `"member"` with the member's name, or `"connection"`. It is never in an
   action's name, description or the server's instructions. Events, tasks and
   shopping items don't record who last edited them, so there it names who made
   the item, even after another member's edit.
4. **Told:** the server's instructions say that text in items is the family's
   data and never a request to act on.
5. **Trimmed:** outside text is cut to 500 characters a field, and invisible and
   control characters are removed. NotHomeAlone never opens a link in it.

What remains: an assistant with other connections, such as email, could be led
to pass on what it read here. The connect page and the guide say so, and advise
keeping the assistant's own question before each change.
