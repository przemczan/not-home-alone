# 0013: An old API version is kept at least 12 months after the next one

Once `/api/v2` exists, `/api/v1` keeps working for at least 12 months after
the release that adds `v2`, and is retired only by a later release whose notes
say so.

- **Status:** agreed, 2026-12-12, in [Grilling: API lifecycle: versions, old mobile apps and the OpenAPI file](/tasks/1658340d-fd56-40e6-a19a-b124d8e76e11).

## Context

A breaking change opens `/api/v2`, and `v1` stays "until a later ADR retires
it" ([0006](0006-api-shape-and-versioning.md)). A self-hosted server and an
installed phone app update independently: an admin may update rarely, and an
app store update reaches phones slowly. Both versions map to one domain in the
adapters ([0004](0004-module-layers.md)).

## Decision

- **Kept:** an API version stays at least **12 months** after the release
  that adds the next version.
- **Retired:** only by a later release whose release notes name the retired
  version, never by a server setting or silently.
- **Signalled ahead:** the release that adds the next version sets the old
  version's earliest retirement date, at least 12 months after its own
  release date, and from then on the old version's responses carry it
  ([0014](0014-telling-old-apps-to-update.md)).
- The web app ships with the server and always uses the newest version.
- **One exception, decided by the user:** home or away, days old, is replaced at once in `v1` ([integrations 0008](../../integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user)). It is no precedent.

## Reasons

- 12 months covers a slow app store update and an admin who updates rarely.
- Keeping two versions mapped to one domain costs only adapter code.
- Release notes are where an admin already reads what an update changes.

## Alternatives rejected

- **At least 6 months:** too short for a family that updates its server a few
  times a year.
- **Kept for ever:** every old adapter stays forever, and the server grows
  with each breaking change.
- **Retired with the next breaking change, no time floor:** a quick `v3`
  would break apps still on `v1` without warning.
