# 0010: The phone says whether it moves, beside the mode

Each position may carry `moving`. The server keeps it and gives it back with
the member's newest position, and the family map shows who is on the move.
Where the phone didn't say, the map shows nothing.

- **Status:** agreed, 2026-12-24, in [Show who is moving on the family map](/tasks/f0390ccf-df13-44f4-888b-d4d2ee45e7aa).

## Context

- The [design](../../mobile-app/design/new-design.html) shows who is moving.
- The stored `mode` can't tell: an open map switches every phone it shows to
  live ([0007](0007-live-position-and-locate-now.md)). The phone keeps
  tracking still or moving under live ([0003](0003-android-collection.md)).

## Decision

- **Upload:** an optional boolean `moving` beside `mode`, from the still or
  moving state under live. The phone's queue keeps it with the position.
- **Unknown is left out.** The service starts in moving mode only to get the
  first positions quickly, so it sends no `moving` until a movement signal, a
  fix more than 100 m from an earlier one, or 5 minutes in one place told.
- **Database:** a nullable `moving` in `location_positions` and
  `location_latest`; null when the phone didn't say.
- **Answer:** `latest.moving` in `GET /api/v1/location/members`, left out when
  null. A path's positions don't have it.
- **The map** shows someone as moving only while they share and the position is
  less than 2 hours old, as after that it says "Last seen". It shows what the
  newest position said, so someone who has just stopped stays moving until
  their next one.
- **An app newer than its server:** the older server refuses the unknown field
  with 422, on which the phone would drop the batch
  ([0004](0004-sending-and-offline-queue.md)). So a batch with `moving` that
  gets a 422 is sent once more without it.
- **Added 2026-12-27:** `silentAtRest` came after `moving`
  ([0002](0002-child-control-and-consent.md#decision)). A batch that gets a 422 is
  sent again without `silentAtRest`, and only then without `moving` too, so a
  server that knows `moving` still gets it.

## Why not

- **Guess it from `mode`, or from the distance between positions:** wrong
  while live, and wrong for phones that send rarely.
- **A new API version:** both fields are optional, so nothing breaks.
