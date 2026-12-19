# 0004: Positions wait in a Room queue and are sent in batches

Every position goes first into a queue in the app's Room database, with an id
made on the phone. The location service sends the queue in batches, oldest
first, retries with backoff, and keeps at most 10,000 positions.

- **Status:** agreed, 2026-12-19, in [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e), settled from the research.

## Context

- A phone loses its connection in a lift, on a train or abroad; positions
  taken meanwhile should still reach the server
  ([offline](../research/android-background-location.md#sending-when-offline)).
- OwnTracks and Traccar Client queue in a local database and send one position
  per request. One request per batch costs the radio less
  ([update intervals](../research/android-background-location.md#update-intervals-and-battery)).
- The app has a Room database in `shared` for the shopping list's offline copy
  and outbox; other modules are online only, and sign-out clears Room
  ([mobile-app 0006](../../mobile-app/decisions/0006-secure-storage-cache-offline.md)).
  Location is the second module that writes to it.
- An offline change elsewhere carries an id made on the device, so a retry
  can't store it twice
  ([live-updates 0007](../../live-updates/decisions/0007-shopping-list-offline-queue.md)).
- Offline states in the app follow
  [mobile-app 0017](../../mobile-app/decisions/0017-loading-empty-error-offline.md).

## Decision

**The queue.**

- A `location_queue` table in the app's Room database: the position's id (a
  UUID made on the phone), latitude, longitude, accuracy, the time the fix was
  taken, and the mode it was taken in ([0003](0003-android-collection.md)).
- Every fix goes into the queue first, connected or not.
- **Cap:** 10,000 positions, about a week of moving mode. Past it the oldest
  are dropped, as the server would purge them soon anyway
  ([0006](0006-storage-and-retention.md)).
- **Sign-out** clears the queue with the rest of Room, as mobile-app 0006
  says; positions not yet sent are lost, and sharing stops.

**Sending.**

- The location service sends; there is no separate worker
  ([0003](0003-android-collection.md#decision)).
- **When:** as soon as a fix arrives in live mode; every 2 minutes in moving
  mode; when a batch of fixes is delivered in still mode; at once when moving
  or live mode begins; and when the connection comes back.
- **How:** `POST /api/v1/location/positions`, at most 100 positions a request,
  oldest first, through the generated API client with the app's bearer
  session ([mobile-app 0004](../../mobile-app/decisions/0004-generated-api-client.md)).
- **On the server:** a position whose id is already stored is ignored, so a
  retry is safe. The answer says whether someone is watching the member's map
  ([0007](0007-live-position-and-locate-now.md)).
- **Answers:**
  - 2xx: the batch leaves the queue. A position the server refuses on its
    own, such as one with a latitude out of range, is named in the answer and
    logged; the rest of the batch is stored;
  - 422 (the request as a whole is malformed): the batch is dropped and the
    error logged, so one bad request can't block the queue;
  - 401: sending stops until the member signs in again;
  - 403 (the member no longer has edit) or 404 `module-switched-off` (the
    module is off, as the platform answers
    [modules 0003](../../modules/decisions/0003-switching-at-run-time.md)):
    the queue is cleared and the service stops;
  - a network error, a timeout or 5xx: retry.
- **Retries:** back off from 15 seconds, doubling, up to 5 minutes, with
  jitter. A connection coming back sends at once.
- **Only the app sends.** The positions route accepts only a session the
  mobile app signed in with
  ([accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md)),
  never a cookie session; the web app doesn't share
  ([spec](../spec.md#who-sees-whom)).

## Reasons

- Queuing every fix keeps one path for online and offline, and nothing is lost
  in a short gap.
- An id from the phone makes retries harmless.
- Batches save the radio; at 150–300 bytes a position the traffic stays small.
- Sending from the location service keeps it free of the `dataSync` service's
  daily limit and of job quotas.
- A cap keeps a phone that is offline for weeks from filling its storage, and
  the server would drop old positions past the family's history anyway.

## Alternatives rejected

- **One position per request, as OwnTracks and Traccar do:** more radio
  wake-ups for the same data.
- **WorkManager for uploads:** job quotas apply even with a foreground service
  on Android 16, and it adds a second scheduler.
- **No offline queue, only the newest position:** a family loses the route of
  a trip without coverage, and places can't be checked for it.
- **An unlimited queue:** unbounded storage on a phone that never reconnects.
