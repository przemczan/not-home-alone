# 0016: The API is documented for others by its OpenAPI file

Others may build on the API. Its documentation is the OpenAPI file, with a
description on every route and field; the version rules are its stability
promise.

- **Status:** agreed, 2026-12-12, in [Grilling: API lifecycle: versions, old mobile apps and the OpenAPI file](/tasks/1658340d-fd56-40e6-a19a-b124d8e76e11).

## Context

The OpenAPI file is published with each release and by each server
([0015](0015-openapi-file-published.md)). Self-hosting families often script
their server or join it to Home Assistant
([0018](0018-webhooks-and-home-assistant-later.md)). The server runs on 2 GB
([0001](0001-minimum-target-server.md)).

## Decision

- **Documented:** every route and every field in the route table carries a
  description, which goes into the OpenAPI file. A check fails when one is
  missing ([0011](0011-checks-and-tooling.md)).
- **Stability promise:** the version rules: additive changes within a version
  ([0006](0006-api-shape-and-versioning.md)), an old version kept at least 12
  months ([0013](0013-api-version-lifetime.md)).
- **No rendered docs now:** no hosted docs site and no reference page on the
  instance; any OpenAPI viewer reads the file.

## Reasons

- A described OpenAPI file serves client generators and human readers alike.
- A rendered page adds a dependency to a small server, and can come later
  without changing the API.

## Alternatives rejected

- **A rendered reference page at `/api/docs`, such as Scalar:** a dependency
  for little gain now.
- **The API internal to NotHomeAlone's own apps:** families couldn't rely on
  it for scripts and integrations.
