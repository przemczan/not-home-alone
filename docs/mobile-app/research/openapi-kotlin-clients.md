# A Kotlin Multiplatform client from our OpenAPI file

Which generator turns `packages/contracts/openapi.json` into a Ktor client for
Kotlin Multiplatform, and how the live-updates socket and tus uploads work on
KMP. Facts and trade-offs for the mobile app's ADRs, not decisions.

Checked 2026-12-15. Generators were run against the real file here (OpenJDK 17).
Versions come from Maven Central metadata and GitHub releases.

| Tool | Version | Released | How checked |
| --- | --- | --- | --- |
| openapi-generator (`kotlin`, `multiplatform`) | 7.28.0 | 2026-11-26 | run, compiled for JVM, decode test |
| Fabrikt (`io.fabrikt:fabrikt`) | 30.0.0 | 2026-12-08 | run, output read, not compiled |
| ogen (`de.quati.ogen` Gradle plugin) | 0.19.0 | 2026-12-02 | tried; the plugin needs JDK 21 |
| Ktor client | 3.6.2 | 2026-11-25 | Maven Central, Darwin engine source |
| kotlinx.serialization | 1.13.0 | Maven Central updated 2026-11-11 | metadata only |
| Ktus (`com.ldartools:ktus`) | 1.2.1 | 2026-11-19 | README only |
| tus-java-client / tus-android-client | 0.5.1 / 0.1.12 | both 2025-05-12 | Maven Central |

## The input

Facts about `openapi.json` (OpenAPI 3.1.0, 50,529 lines), read with `node`:

- **170 paths, 233 operations,** each with an `operationId` (`getSession`,
  `signIn`, ...). No operation has a tag.
- **No `components` at all:** no `$ref`, no shared schemas, no
  `securitySchemes`. Every schema is inline, so generators make up names
  (`GetSession200ResponseOneOf1`) and bearer auth isn't declared.
- **Nullables are 3.1 style, two ways:** 450 `anyOf: [T, {type: "null"}]` (zod's
  `.nullable()`) and 412 `type: ["string", "null"]`. No 3.0 `nullable: true`.
- **Unions:** 109 `oneOf`, none with a `discriminator`. Each has a property with
  a `const` in every branch, a discriminator in all but name: `kind` (79),
  `unit` (19), `signedIn`, `method`, `reason`, `type`, `setting`, `source`,
  `purpose`. 10 more `anyOf` are real unions: reminders (`{minutesBefore}` or
  `{daysBefore, time}`), a shopping item name (`string` or `{id, name}`), a
  folder filter.
- **Errors:** every operation has a `default` `application/problem+json`
  response (`type`, `title`, `status` required; `detail`, `reasons: string[]`
  optional). 413 is declared once, on upload creation.
- **Formats:** `uuid` 575, `date-time` 358, `date` 99, `uri` 17, `email` 10,
  `binary` 11; 1,201 `pattern`s; 1,338 `additionalProperties` (almost all
  `false`).
- **Odd corners:** 29 WebAuthn objects with `additionalProperties: {}`, empty
  objects as audit-log `details`, numeric enums (`minutesBefore: 0 | 5 | … |
  10080`), downloads as `*/*` and `text/calendar`, tus PATCH as
  `application/offset+octet-stream`.

## Each generator tried

### openapi-generator 7.28.0, `kotlin` with `library=multiplatform`

Run with `-g kotlin --library multiplatform` and `dateLibrary=kotlinx-datetime`.
One warning: "OpenAPI 3.1 support is still in beta". It makes 446 models and one
`DefaultApi.kt` of 8,391 lines (no tags). The generated Gradle file pins Kotlin
2.4.0, Ktor 3.5.1, kotlinx.serialization 1.11.0, kotlinx-datetime 0.8.0.

- **Nullables are right:** both 3.1 forms become `String?`, `Language?`, etc.
  `date-time` is `kotlin.time.Instant`, `date` is `kotlinx.datetime.LocalDate`;
  `uuid` stays `String`.
- **oneOf/anyOf are wrong by default.** Each union is merged into one data class
  of all branches' fields, all `@Required`, and the last branch's `const` wins.
  `GetSession200Response` has `signedIn` as an enum with only `false` plus every
  signed-in field required, so neither answer decodes. The shopping-name `anyOf`
  can't carry a plain string.
- **Wrappers fix that:** `generateOneOfAnyOfWrappers=true` works with
  `multiplatform`. Each union becomes `data class X(var actualInstance: Any?)`
  with a serializer that tries each branch in order; the `const` fields make the
  match exact. It's not sealed: code matches on `actualInstance`, with no
  exhaustiveness check. Discriminator support (7.16.0) needs an `allOf`
  hierarchy; sealed `oneOf` classes (#23309) are an open PR.
- **It doesn't compile as generated:** `compileKotlinJvm` gave 52 errors in 15
  files. Objects with properties and `additionalProperties: {}` extend
  `HashMap<String, Any>()()` (a syntax error). Empty objects become `Map<String,
  Any?>` (no serializer). An enum value `name` clashes with `Enum.name`. A
  number enum's default is `(7).toDouble()`.
- **Number enums also break at run time:** emitted with `@SerialName("15.0")`,
  so `{"minutesBefore":15}` fails to decode. As integer enums they decode but
  encode as `"15"`, a string.
- **Problem responses aren't typed into the calls.** The shared problem schema
  becomes one model (`GetHealthDefaultResponse`). Calls return `HttpResponse<T>`
  (`success`, `status`, `typedBody()`); we'd decode the problem ourselves,
  registering `application/problem+json` with `ContentNegotiation`. Downloads
  return `OctetByteArray` (whole file in memory). With no security declared,
  `requiresAuthentication = false` everywhere; our own Ktor plugin sets the
  bearer header.

**With a small pre-generation transform it compiles and round-trips.** Changes
to a copy of the spec: drop `additionalProperties: {}` where `properties` exist
(29), drop `default` on number enums (1), turn integer number enums into plain
`integer` (27). Options: `generateOneOfAnyOfWrappers=true`,
`--enum-name-mappings=name=name_`, `--type-mappings=AnyType=JsonElement` with
`--import-mappings=JsonElement=kotlinx.serialization.json.JsonElement`. The
result compiled for JVM with 0 errors and 0 warnings: 460 files, 40,931 lines,
2.4 MB. A test decoded a signed-out session and a reminder
`{"minutesBefore":15}` and encoded the reminder back unchanged. Hoisting unions
into `components` first gives readable names (`GetSessionResponse200True`); not
compiled.

### Fabrikt 30.0.0

Run for models and a Ktor client with kotlinx.serialization: one warning, 1,132
files, one client per path prefix returning `NetworkResult<T>`. Not usable on
KMP as it stands:

- **JVM types** in models: `java.util.UUID` (264 imports), `java.net.URI`,
  `java.math.BigDecimal`; `--custom-type-mapping` could map them.
- **Unions without a discriminator become `JsonElement`** (284 uses), so
  `getSession()` returns `NetworkResult<JsonElement>`. Sealed interfaces need a
  declared discriminator (or Jackson deduction, JVM-only).
- **A sealed interface extends itself** (`CreateCalendarEventResponseRepeat :
  CreateCalendarEventResponseRepeat`), so the output wouldn't compile.

### ogen 0.19.0 (not run)

A Gradle plugin that claims OpenAPI 3.0/3.1/3.2, KMP source sets, Ktor clients,
`oneOf` as sealed interfaces, `kotlin.uuid.Uuid` and an `Option` type for
left-out properties. It needs a JDK 21 build JVM (this machine has 17), so it
wasn't tried. One maintainer, 0.x. The one worth a spike if a sealed `oneOf`
matters.

### Others, from docs only

openapi2ktor 1.0.7 (2025-12-15, KMP not stated), kotlin-sdkgen 0.4.0
(2026-08-30) and openapi-kmp-gen 1.6.0 (2026-09-20) are small projects; not
tried. **Downgrading to 3.0 doesn't help:** nullables already come out right,
and the faults are in union and odd-schema handling, which 3.0 has too.

## Live updates socket

- **Ktor's `WebSockets` plugin** works on both mobile engines: OkHttp on
  Android, Darwin on iOS (an `NSURLSessionWebSocketTask`). CIO is reported to
  lack TLS on Kotlin/Native (2025), so not an iOS option.
- **The `Authorization` header** (ADR 0007: native apps send the bearer on the
  upgrade to `/api/v1/events`, never in the URL) is set in the request block
  with `header(HttpHeaders.Authorization, "Bearer $t")`. OkHttp does on the
  upgrade. Ktor 3.6.2's Darwin `toNSUrlRequest()` copies all but
  `Proxy-Authorization`. Apple lists `Authorization` as reserved for URLSession,
  but DTS says setting it on the request is the way for custom auth; not tested
  on a device. Ktor's `Auth` plugin may not apply to socket requests, so set the
  header by hand.
- **Ours to write:** reconnect with backoff and jitter (also on network change
  or app foreground), resending the stream id and last `sequence` (live-updates
  0001), and refetch-everything on the server's say-so. The server pings every
  30 s (`HEARTBEAT_EVERY_MS`); Ktor answers itself.

## tus uploads

- **Server** (ADR 0008, `apps/server/src/platform/storage/uploads/`): tus 1.0.0
  only; any other `Tus-Resumable` gets 412. Core plus creation (`POST
  /api/v1/uploads` with `Upload-Length`, `Upload-Metadata`, answering
  `Location`), expiration (`Upload-Expires`) and termination (`DELETE`). Resume
  is `HEAD` (`getUploadOffset`) then `PATCH` with `Upload-Offset`. 413 carries
  `Tus-Max-Size`. No checksum, creation-with-upload, deferred length or
  `OPTIONS` route.
- **tus-java-client / tus-android-client:** JVM and Android only, no release
  since May 2025. **Ktus** 1.2.1: a KMP client on our own Ktor `HttpClient`,
  Apache-2.0, with chunked PATCH (adaptive size), resume store, retries and
  termination; one GitHub star, one maintainer.
- **Our own:** the client side is four requests; the generated client has
  `createUpload`, `getUploadOffset`, `appendToUpload` and `cancelUpload`, but
  `appendToUpload` takes the chunk as a `ByteArray`. A hand-written loop (about
  150 lines) can stream chunks from a file and keep `Location` and the offset to
  resume after a kill.

## What this means for NotHomeAlone

- **Generator:** openapi-generator `kotlin`/`multiplatform`, pinned at 7.28.0,
  with the wrappers and mappings above: the only one tried that compiles against
  our file and decodes our unions. Spike ogen 0.19.0 on JDK 21 first; it
  promises sealed interfaces and real 3.1.
- **Pre-generation transform:** a small script in `tools/` writes a fixed copy
  of the spec (the three changes above), optionally hoisting unions into
  `components` for stable names; cheaper than patching templates or output.
  Longer term, the server's zod-to-OpenAPI step could emit components and
  `discriminator`s itself.
- **Unions:** keep the wrappers, adding a hand-written `sealed interface` facade
  only where screens branch on them (session, notifications, audit log).
  Serializers keyed on the `const` property are the fallback if try-in-order
  decoding proves too slow or loose.
- **Problems:** a hand-written `ApiProblem` (`type`, `title`, `status`,
  `detail`, `reasons`) and a non-2xx `HttpResponse` helper; skip the generated
  `*DefaultResponse`.
- **Commit the generated code** (about 41k lines) in its own KMP module (models
  plus API, not the generated Gradle files). The app build then needs no Java
  generator or Node, and spec changes show as reviewable Kotlin diffs. A CI job
  runs the transform and the pinned generator and fails on `git diff
  --exit-code`, like the check on `openapi.json`.
- **Files:** downloads and uploads bypass the generated calls (they buffer whole
  bodies): Ktor streaming for Range downloads, Ktus or our own tus loop.

## Not confirmed

The generated client on iOS (no Mac); ogen's output on our file; Fabrikt's after
type mappings; a hand-set `Authorization` on the iOS socket upgrade; Ktus
against our server; the kotlinx.serialization 1.13.0 release date.
