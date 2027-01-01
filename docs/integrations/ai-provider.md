# AI provider and "Just say it"

How an admin connects an AI provider, what is sent to it, and how a member turns
one sentence into an event, a shopping item and a task. The sources are in
[research/ai-apis.md](research/ai-apis.md).

## Connecting one

Settings › Integrations › AI provider. Off by default, and one at a time.

| Kind | What the admin gives |
|---|---|
| **OpenAI-compatible:** OpenAI, or a local model through Ollama, LM Studio, llama.cpp or vLLM | the base address, such as `http://192.168.1.20:11434/v1`; a key if it needs one; the model |
| **Claude** | a key; the model |

- **Models** are listed from the provider, and can be typed when it lists none.
- **Test** sends the made-up sentence "buy milk" and shows whether a usable
  answer came, how long it took, or what is wrong. It must pass before the
  provider can be turned on, for this very address, key and model; else turning
  it on answers `ai-provider-not-tested`. It also finds which form of request the
  service takes, and saves it. A test can come before saving: the server keeps
  the last one that passed in memory, so after a restart an unsaved connection
  is tested again.
- **The key** is stored sealed with the instance's secret key, as the mail
  server's password is. It is never shown again: the screen says only that one
  is set. Changing the address clears it, so a key never goes to a new address.
- **The home network** is allowed with the same tick as for
  [webhooks](webhooks.md#addresses), with `http://` only there. The server's
  own machine is allowed too, as a local model often listens only there. With
  the tick on, **nothing outside the home network is reached**, so the note
  below holds.
- **What it may suggest:** Calendar, Shopping list and Tasks, each of which the
  admin can switch off. **Chat, Documents and Location are off**, and nothing
  uses them yet, so no switch is shown for them.
- **Children may use it** is off by default.
- Before it is turned on, the screen says what is sent and to whom. For a local
  model: "Sentences stay on your network". For Claude and OpenAI it links to
  their data terms; for another address, its operator's terms apply.

## "Just say it"

1. A member types a sentence of up to 500 characters, such as "dentist Friday
   at 5, buy milk, remind Tomek about the bins".
2. NotHomeAlone shows up to 10 suggestions, each an event, a shopping item or a
   task, to change, leave out or confirm.
3. **Nothing is added until the member confirms.** Each confirmed one goes
   through the normal API with the member's own permissions, and one that fails
   stays on screen with its reason while the others are added.

- It shows only while a provider is on and the member has edit on one of the
  three modules. A kind they can't add isn't suggested.
- **Dates** are read in the member's
  [time zone](../accounts-and-access/decisions/0025-member-time-zone.md), in
  English and Polish. A task's due time is then turned into the family's.
- **People:** the provider answers a name as written, in its basic form, and the
  server matches it to a member's display name, or to a first name only one
  member has, ignoring case and accents. No match, or two, leaves it for the
  member to pick.
- **The list** for a shopping item is picked on screen, the last one used first.
- The sentence, the answer and the suggestions are never stored or logged.

## What is sent

Exactly this, and nothing from the family's items:

- a fixed instruction, the same for every family;
- the sentence;
- today's date, the weekday, the time and the member's time zone;
- the language, and which of the three kinds may be suggested.

Never a member's name, id, email or address, unless the member typed it in the
sentence. The provider does see the server's internet address and the key.

The sentence goes only to who the screen said reads it. When an admin has changed
the provider since, nothing is sent, and the member sees who reads it now first.

- **The answer is only data.** The provider gets no tools. The server checks
  every field against the API's own rules, drops what doesn't fit and ignores
  anything else, so a sentence pasted from elsewhere can suggest, not do.
- The answer must be complete: a cut or refused one counts as not usable.

## When it fails

The sentence stays in the field in every case, and the member can add things by
hand.

| What happened | The member sees | Also |
|---|---|---|
| An admin turned it off, or the member may no longer use it | "“Just say it” is off now." | the field stays until it is emptied |
| No answer in 30 seconds (60 for OpenAI-compatible, as a local model may have to load), no connection, or the provider is down or busy | "“Just say it” isn't working right now. Try again in a moment." | |
| The key is refused, credit is used up, or the model is gone | "“Just say it” needs an admin's attention." | admins get one admin alert, until a call works again |
| The answer can't be used, or was refused | "That didn't work. Try saying it another way." | |
| The provider was changed since the screen said who reads the sentence | "Your sentence wasn't sent: the AI provider has just changed." and who reads it now | nothing was sent |
| Nothing to add was found | "Nothing to add was found in that." | |
| Too many tries | "Too many tries. Wait a few minutes." | |

- **Limits:** 30 sentences an hour per member, one at a time per member and 4 in
  all. A member's second at once counts as too many tries; a fifth in all, as a
  provider that is busy. An admin tests or lists models 10 times a minute.
- **A refused request (400):** Claude also answers it when the account's spend
  limit is reached, and the test already proved the form of request, so it needs
  an admin. Another service may refuse the sentence itself, so there the answer
  counts as not usable.
- When the member leaves or taps Stop, the call is ended.
- The audit log and the admin alert say what changed and why calls fail, never
  the key.
- A failed call isn't repeated by itself, as it may cost money.
