# Research: what a Home Assistant integration needs from the server

Facts from Home Assistant's developer and user docs, read on 2026-12-26. They
inform [home-assistant.md](../home-assistant.md) and
[webhooks.md](../webhooks.md), and are not the spec.

## Setting up a connection

- The set-up must [test the connection][test] before it finishes, and refuse the
  same server [twice][unique]. For that it needs a stable id that isn't an
  address or a name the user can change ([config flow][flow]).
- A refused token should start [signing in again][reauth], which checks that it
  is still the same server. So 401 must mean only that the token is bad.
- A server that is down at start is [tried again][failures] by Home Assistant.
- HTTPS certificates are checked by default ([aiohttp][aiohttp]).

## Staying up to date

- Data pushed by a server fits its [coordinator][fetch], with no polling; such an
  integration is `local_push` ([manifest][manifest]).
- We found no advice on reconnecting a WebSocket. Refetching after a gap is our
  own reading.

## What it shows

- A [calendar][calendar] asks for events between two moments, repeats already
  worked out, with a title, start and end.
- A [to-do list][todo] can be read-only: adding, changing and deleting are each
  optional.
- **Home or away** needs no position: a [device tracker][tracker] can be given
  the zones it is in, so `zone.home` or none. The older `location_name` is
  [going away][tracker-change].
- Its [notify entity][notify] takes only a message and a title, so choosing
  members needs an action of the integration's own.

## Triggers and actions

- New [device triggers][device-trigger] aren't accepted any more. An
  [event entity][event], and the triggers Home Assistant has for calendars and
  to-do lists, cover ours.
- [Actions][actions] are registered by the integration, and need errors they can
  tell apart.

## Its webhook trigger

The [webhook trigger][webhook] listens at `/api/webhook/<id>`, takes POST and
PUT from the local network by default, and has only the id as its secret. Its
code checks no signature and answers 200 for an unknown id.

[test]: https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-before-configure
[unique]: https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/unique-config-entry
[flow]: https://developers.home-assistant.io/docs/core/integration/config_flow
[reauth]: https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reauthentication-flow
[failures]: https://developers.home-assistant.io/docs/integration_setup_failures
[aiohttp]: https://docs.aiohttp.org/en/stable/client_advanced.html
[fetch]: https://developers.home-assistant.io/docs/integration_fetching_data
[manifest]: https://developers.home-assistant.io/docs/creating_integration_manifest
[calendar]: https://developers.home-assistant.io/docs/core/entity/calendar
[todo]: https://developers.home-assistant.io/docs/core/entity/todo
[tracker]: https://developers.home-assistant.io/docs/core/entity/device-tracker
[tracker-change]: https://github.com/home-assistant/developers.home-assistant/blob/master/blog/2026-06-15-device-tracker-changes.md
[notify]: https://developers.home-assistant.io/docs/core/entity/notify
[device-trigger]: https://developers.home-assistant.io/docs/device_automation_trigger
[event]: https://developers.home-assistant.io/docs/core/entity/event
[actions]: https://developers.home-assistant.io/docs/dev_101_services
[webhook]: https://www.home-assistant.io/docs/automation/trigger/#webhook-trigger
