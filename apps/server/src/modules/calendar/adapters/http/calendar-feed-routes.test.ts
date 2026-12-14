import { createHash } from "node:crypto";
import {
  CALENDAR_MODULE_KEY,
  problemMediaType,
  problemTypes,
  type CalendarEvent,
  type CalendarFeedLink,
  type CalendarFeedLinkStatus,
  type CalendarOccurrenceList,
  type MadeCalendarFeedLink,
  type MemberCalendarFeedLinkList,
  type Permission,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { createLogger } from "../../../../platform/logger.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import {
  ADDRESS_BLOCK_MS,
  FETCHES_PER_HOUR,
  WRONG_LINKS_PER_MINUTE,
} from "../../application/feed-throttle.ts";

// The iCal feed's links and the feed itself (docs/calendar/spec.md#the-ical-feed,
// docs/calendar/decisions/0013-ical-feed-as-built.md), on the same family set-up as
// calendar-routes.test.ts. The feed is fetched as a phone does: no session, no API headers.

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** Far above the feed's own limits, so only those are tested. */
const ampleApiRateLimit = { limit: 100_000, windowMs: 60_000 };

async function newFamily(options: FamilyOptions = {}): Promise<Family> {
  const family = await makeFamily({ apiRateLimit: ampleApiRateLimit, ...options });
  families.push(family);
  return family;
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  url: string,
  payload?: object,
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

async function noContent(response: Promise<InjectResponse>): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(204);
}

const linkUrl = "/api/v1/calendar/feed-link";

async function makeLink(
  family: Family,
  member: SignedInTestMember,
  onlyTakingPart = false,
): Promise<MadeCalendarFeedLink> {
  return answered<MadeCalendarFeedLink>(
    call(family, member, "POST", linkUrl, { onlyTakingPart }),
    201,
  );
}

/** The feed's path and query, as a phone asks for it. */
function pathOf(made: MadeCalendarFeedLink): string {
  return new URL(made.url).pathname;
}

function secretOf(made: MadeCalendarFeedLink): string {
  const token = pathOf(made).split("/").at(-1) ?? "";
  return token
    .replace(/\.ics$/, "")
    .split("_")
    .slice(1)
    .join("_");
}

function publicIdOf(made: MadeCalendarFeedLink): string {
  return (pathOf(made).split("/").at(-1) ?? "").split("_")[0] ?? "";
}

interface FeedRequest {
  readonly method?: "GET" | "HEAD";
  readonly remoteAddress?: string;
  readonly headers?: Record<string, string>;
}

/** Fetches a feed with no session and none of the API's headers, as a phone's calendar does. */
async function fetchFeed(
  family: Family,
  path: string,
  request: FeedRequest = {},
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method ?? "GET",
    url: path,
    remoteAddress: request.remoteAddress ?? family.nextAddress(),
    ...(request.headers === undefined ? {} : { headers: request.headers }),
  });
}

/** The feed's text, after a 200. */
async function feedOf(family: Family, made: MadeCalendarFeedLink): Promise<string> {
  const response = await fetchFeed(family, pathOf(made));
  expect(response.statusCode, response.body).toBe(200);
  return response.body;
}

async function expectEnded(family: Family, made: MadeCalendarFeedLink): Promise<void> {
  expectProblem(await fetchFeed(family, pathOf(made)), 404, problemTypes.notFound);
}

/** The feed's lines, each folded line joined again (RFC 5545, 3.1). */
function linesOf(feed: string): string[] {
  return feed.replaceAll(/\r\n[ \t]/g, "").split("\r\n");
}

/** Each VEVENT's lines. */
function eventsOf(feed: string): string[][] {
  const events: string[][] = [];
  let current: string[] | undefined;
  for (const line of linesOf(feed)) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT" && current !== undefined) {
      events.push(current);
      current = undefined;
    } else current?.push(line);
  }
  return events;
}

/** The SUMMARY of each VEVENT, sorted, each once. */
function summariesOf(feed: string): string[] {
  const summaries = eventsOf(feed).flatMap((lines) =>
    lines
      .filter((line) => line.startsWith("SUMMARY"))
      .map((line) => line.split(":").slice(1).join(":")),
  );
  return [...new Set(summaries)].toSorted();
}

function eventTitled(feed: string, title: string): string[] | undefined {
  return eventsOf(feed).find((lines) =>
    lines.some((line) => line.startsWith("SUMMARY") && line.endsWith(`:${title}`)),
  );
}

async function madeEvent(
  family: Family,
  member: SignedInTestMember,
  payload: object,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(
    call(family, member, "POST", "/api/v1/calendar/events", payload),
    201,
  );
}

function event(title: string, extra: object = {}): object {
  return {
    title,
    allDay: false,
    start: "2026-03-10T17:00",
    end: "2026-03-10T18:00",
    timeZone: "Europe/Warsaw",
    ...extra,
  };
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [CALENDAR_MODULE_KEY]: permission },
    }),
  );
}

async function setDisabled(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  disabled: boolean,
): Promise<void> {
  await answered(
    call(family, admin, "PUT", `/api/v1/members/${member.member.id}/disabled`, { disabled }),
  );
}

async function switchCalendar(
  family: Family,
  admin: SignedInTestMember,
  on: boolean,
): Promise<void> {
  await answered(
    call(family, admin, "PUT", `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`, { on }),
  );
}

function linkRows(family: Family): unknown[] {
  return family.database.sqlite.prepare("SELECT * FROM calendar_feed_links").all();
}

/** An admin, a Parent and a Child, each signed in. */
async function household(family: Family): Promise<{
  admin: SignedInTestMember;
  parent: SignedInTestMember;
  child: SignedInTestMember;
}> {
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Ewa" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  return { admin, parent, child };
}

describe("a feed link", () => {
  it("is answered once, with its secret, and only the secret's hash is kept", async () => {
    const family = await newFamily();
    const { parent } = await household(family);

    const link = await makeLink(family, parent, true);

    expect(link.url).toMatch(
      new RegExp(`^${family.origin}/api/v1/calendar/feed/[a-z0-9]{12}_[A-Za-z0-9_-]{43}\\.ics$`),
    );
    expect(link.webcalUrl).toBe(link.url.replace(/^https?:\/\//, "webcal://"));
    expect(link).toMatchObject({
      onlyTakingPart: true,
      createdAt: family.clock.now().toISOString(),
    });

    const status = await call(family, parent, "GET", linkUrl);
    expect(status.statusCode).toBe(200);
    expect(status.body).not.toContain(secretOf(link));
    expect(status.json<CalendarFeedLinkStatus>()).toEqual({
      link: {
        onlyTakingPart: true,
        createdAt: family.clock.now().toISOString(),
        lastFetchedAt: null,
      },
    });

    const rows = linkRows(family);
    expect(rows).toEqual([
      expect.objectContaining({
        id: publicIdOf(link),
        member_id: parent.member.id,
        secret_hash: createHash("sha256").update(secretOf(link)).digest(),
      }),
    ]);
    expect(JSON.stringify(rows)).not.toContain(secretOf(link));
  });

  it("is null with none, and its option changes while the link stays", async () => {
    const family = await newFamily();
    const { parent } = await household(family);

    expect(await answered<CalendarFeedLinkStatus>(call(family, parent, "GET", linkUrl))).toEqual({
      link: null,
    });
    expectProblem(
      await call(family, parent, "PATCH", linkUrl, { onlyTakingPart: true }),
      404,
      problemTypes.notFound,
    );

    const link = await makeLink(family, parent);
    expect(
      await answered<CalendarFeedLink>(
        call(family, parent, "PATCH", linkUrl, { onlyTakingPart: true }),
      ),
    ).toMatchObject({ onlyTakingPart: true });
    expect(linkRows(family)).toMatchObject([{ id: publicIdOf(link), only_taking_part: 1 }]);
  });

  it("answers a malformed, unknown or wrong-secret token as not found, never a 400 or 401", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    const link = await makeLink(family, parent);
    const wrongSecret = pathOf(link).replace(/_.{43}/, `_${"A".repeat(43)}`);

    for (const path of [
      "/api/v1/calendar/feed/nonsense",
      "/api/v1/calendar/feed/abcdefghijkl_short",
      `/api/v1/calendar/feed/abcdefghijkl_${"A".repeat(43)}.ics`,
      wrongSecret,
    ]) {
      expectProblem(await fetchFeed(family, path), 404, problemTypes.notFound);
    }
  });
});

describe("the feed", () => {
  it("answers an iCalendar file with its headers, with .ics after the token or not", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    await madeEvent(family, parent, event("Swimming"));
    const link = await makeLink(family, parent);

    const response = await fetchFeed(family, pathOf(link));

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers).toMatchObject({
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="calendar.ics"',
      "cache-control": "private, no-cache",
      "x-robots-tag": "noindex",
    });
    const etag = response.headers.etag;
    expect(etag).toBe(`"${createHash("sha256").update(response.rawPayload).digest("base64url")}"`);
    expect(response.body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(summariesOf(response.body)).toEqual(["Swimming"]);

    const withoutSuffix = await fetchFeed(family, pathOf(link).replace(/\.ics$/, ""));
    expect(withoutSuffix.statusCode).toBe(200);
    expect(withoutSuffix.headers.etag).toBe(etag);
  });

  it("answers 304 to a matching If-None-Match, and the headers alone to HEAD", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    await madeEvent(family, parent, event("Swimming"));
    const link = await makeLink(family, parent);
    const first = await fetchFeed(family, pathOf(link));
    const etag = String(first.headers.etag);

    for (const ifNoneMatch of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const response = await fetchFeed(family, pathOf(link), {
        headers: { "if-none-match": ifNoneMatch },
      });
      expect(response.statusCode, ifNoneMatch).toBe(304);
      expect(response.headers).toMatchObject({ etag, "cache-control": "private, no-cache" });
      expect(response.body).toBe("");
    }
    const other = await fetchFeed(family, pathOf(link), {
      headers: { "if-none-match": '"other"' },
    });
    expect(other.statusCode).toBe(200);

    const head = await fetchFeed(family, pathOf(link), { method: "HEAD" });
    expect(head.statusCode).toBe(200);
    expect(head.headers).toMatchObject({
      etag,
      "content-type": "text/calendar; charset=utf-8",
      "content-length": String(first.rawPayload.length),
    });
    expect(head.body).toBe("");

    // A changed event changes the feed, so the old copy is fetched again.
    await madeEvent(family, parent, event("Football"));
    const changed = await fetchFeed(family, pathOf(link), { headers: { "if-none-match": etag } });
    expect(changed.statusCode).toBe(200);
    expect(changed.headers.etag).not.toBe(etag);
  });

  it("holds another member's private event never, and the member's own as CLASS:PRIVATE", async () => {
    const family = await newFamily();
    const { admin, parent } = await household(family);
    await madeEvent(family, parent, event("Swimming"));
    await madeEvent(family, parent, event("Gift shopping", { private: true }));
    await madeEvent(family, admin, event("Dentist", { private: true }));

    const parentFeed = await feedOf(family, await makeLink(family, parent));
    expect(summariesOf(parentFeed)).toEqual(["Gift shopping", "Swimming"]);
    expect(eventTitled(parentFeed, "Gift shopping")).toContain("CLASS:PRIVATE");
    expect(eventTitled(parentFeed, "Swimming")).not.toContain("CLASS:PRIVATE");

    const adminFeed = await feedOf(family, await makeLink(family, admin));
    expect(summariesOf(adminFeed)).toEqual(["Dentist", "Swimming"]);
  });

  it("shows a Child no more than the occurrences screen does", async () => {
    const family = await newFamily();
    const { admin, parent, child } = await household(family);
    await madeEvent(family, parent, event("Swimming", { participants: [child.member.id] }));
    await madeEvent(family, parent, event("Gift shopping", { private: true }));
    await madeEvent(family, admin, event("Dentist", { private: true }));
    await madeEvent(
      family,
      admin,
      event("Breakfast", {
        start: "2026-03-02T09:00",
        end: "2026-03-02T09:30",
        repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 5 } },
      }),
    );

    const screen = await answered<CalendarOccurrenceList>(
      call(family, child, "GET", "/api/v1/calendar/occurrences?from=2026-03-01&to=2026-03-31"),
    );
    const titles = [
      ...new Set(screen.occurrences.flatMap((item) => (item.kind === "event" ? [item.title] : []))),
    ].toSorted();

    expect(titles).toEqual(["Breakfast", "Swimming"]);
    expect(summariesOf(await feedOf(family, await makeLink(family, child)))).toEqual(titles);
  });

  it("with only-taking-part holds the events the member takes part in, and every profile birthday", async () => {
    const family = await newFamily();
    const { admin, parent, child } = await household(family);
    await answered(
      call(family, parent, "PATCH", `/api/v1/members/${parent.member.id}/profile`, {
        birthday: { day: 14, month: 3, year: 1990 },
      }),
    );
    await madeEvent(family, parent, event("Swimming", { participants: [child.member.id] }));
    await madeEvent(family, admin, event("Football", { participants: [admin.member.id] }));

    const everything = await feedOf(family, await makeLink(family, child));
    expect(summariesOf(everything)).toEqual(expect.arrayContaining(["Football", "Swimming"]));

    const link = await makeLink(family, child, true);
    const takingPart = await feedOf(family, link);
    const titles = summariesOf(takingPart);
    expect(titles).toContain("Swimming");
    expect(titles).not.toContain("Football");
    // Ewa's profile birthday stays, though nobody takes part in a birthday.
    expect(titles.some((title) => title.includes("Ewa"))).toBe(true);
  });

  it("notes when it was last fetched, at most every 5 minutes", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    const link = await makeLink(family, parent);
    const status = async (): Promise<CalendarFeedLink | null> =>
      (await answered<CalendarFeedLinkStatus>(call(family, parent, "GET", linkUrl))).link;

    const firstFetch = family.clock.now().toISOString();
    await feedOf(family, link);
    expect(await status()).toMatchObject({ lastFetchedAt: firstFetch });

    family.clock.advance({ minutes: 4 });
    await feedOf(family, link);
    expect(await status()).toMatchObject({ lastFetchedAt: firstFetch });

    family.clock.advance({ minutes: 1 });
    await feedOf(family, link);
    expect(await status()).toMatchObject({ lastFetchedAt: family.clock.now().toISOString() });
  });

  it("logs the link's public id and never its secret", async () => {
    const lines: string[] = [];
    const logger = createLogger("info", {
      write: (line: string) => {
        lines.push(line);
      },
    });
    const family = await newFamily({ logger });
    const { parent } = await household(family);
    const link = await makeLink(family, parent);
    lines.length = 0;

    await feedOf(family, link);
    await fetchFeed(family, `${pathOf(link).slice(0, -10)}AAAAAA.ics`);

    const log = lines.join("");
    expect(log).toContain(publicIdOf(link));
    expect(log).not.toContain(secretOf(link));
    expect(log).not.toContain(secretOf(link).slice(0, 20));
  });

  it("logs no secret when the token's `_` comes percent-encoded", async () => {
    const lines: string[] = [];
    const logger = createLogger("info", {
      write: (line: string) => {
        lines.push(line);
      },
    });
    const family = await newFamily({ logger });
    const { parent } = await household(family);
    const link = await makeLink(family, parent);
    lines.length = 0;

    const response = await fetchFeed(family, pathOf(link).replace("_", "%5F"));

    expect(response.statusCode, response.body).toBe(200);
    const log = lines.join("");
    expect(log).toContain(publicIdOf(link));
    expect(log).not.toContain(secretOf(link).slice(0, 20));
  });
});

describe("the link stops at once", () => {
  it("on a new link, which works in its place", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    const old = await makeLink(family, parent);
    await feedOf(family, old);

    const replacement = await makeLink(family, parent);

    await expectEnded(family, old);
    await feedOf(family, replacement);
    expect(linkRows(family)).toMatchObject([{ id: publicIdOf(replacement) }]);
  });

  it("on Turn off feed, which with no link changes nothing", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    const link = await makeLink(family, parent);

    await noContent(call(family, parent, "DELETE", linkUrl));

    await expectEnded(family, link);
    await noContent(call(family, parent, "DELETE", linkUrl));
    expect(linkRows(family)).toEqual([]);
  });

  it("when the member is removed", async () => {
    const family = await newFamily();
    const { admin, parent } = await household(family);
    const link = await makeLink(family, parent);
    await feedOf(family, link);

    await noContent(call(family, admin, "DELETE", `/api/v1/members/${parent.member.id}`));

    await expectEnded(family, link);
    expect(linkRows(family)).toEqual([]);
  });

  it("when the member's own calendar permission becomes none, for good", async () => {
    const family = await newFamily();
    const { admin, child } = await household(family);
    const link = await makeLink(family, child);
    const other = await makeLink(family, admin);
    await feedOf(family, link);

    await setPermission(family, admin, child, "none");
    await expectEnded(family, link);
    await setPermission(family, admin, child, "view");

    await expectEnded(family, link);
    expect(linkRows(family)).toMatchObject([{ id: publicIdOf(other) }]);
  });

  it("when the calendar is switched off, everyone's, for good", async () => {
    const family = await newFamily();
    const { admin, parent, child } = await household(family);
    const links = [await makeLink(family, parent), await makeLink(family, child)];

    await switchCalendar(family, admin, false);
    for (const link of links) {
      expectProblem(await fetchFeed(family, pathOf(link)), 404, problemTypes.moduleSwitchedOff);
    }
    await switchCalendar(family, admin, true);

    for (const link of links) await expectEnded(family, link);
    expect(linkRows(family)).toEqual([]);
  });

  it("when an admin ends it, which a member with none is not found", async () => {
    const family = await newFamily();
    const { admin, parent } = await household(family);
    const link = await makeLink(family, parent);
    const endUrl = `/api/v1/calendar/feed-links/${parent.member.id}`;

    await noContent(call(family, admin, "DELETE", endUrl));

    await expectEnded(family, link);
    expectProblem(await call(family, admin, "DELETE", endUrl), 404, problemTypes.notFound);
  });
});

describe("a disabled member's link", () => {
  it("answers as not found while they are disabled, and again once they are enabled", async () => {
    const family = await newFamily();
    const { admin, parent } = await household(family);
    const link = await makeLink(family, parent);

    await setDisabled(family, admin, parent, true);
    await expectEnded(family, link);
    expect(linkRows(family)).toHaveLength(1);

    await setDisabled(family, admin, parent, false);
    await feedOf(family, link);
  });
});

describe("the family's links", () => {
  it("are listed to an admin by display name, without an address", async () => {
    const family = await newFamily();
    const { admin, parent, child } = await household(family);
    const childLink = await makeLink(family, child);
    family.clock.advance({ minutes: 1 });
    await makeLink(family, parent);

    const list = await call(family, admin, "GET", "/api/v1/calendar/feed-links");

    expect(list.statusCode, list.body).toBe(200);
    expect(list.body).not.toContain(secretOf(childLink));
    expect(list.json<MemberCalendarFeedLinkList>().links).toEqual([
      {
        memberId: parent.member.id,
        displayName: "Ewa",
        createdAt: family.clock.now().toISOString(),
        lastFetchedAt: null,
      },
      {
        memberId: child.member.id,
        displayName: "Ola",
        createdAt: childLink.createdAt,
        lastFetchedAt: null,
      },
    ]);
  });

  it("are listed and ended by no one but an admin", async () => {
    const family = await newFamily();
    const { admin, parent, child } = await household(family);
    const link = await makeLink(family, admin);

    for (const member of [parent, child]) {
      expectProblem(
        await call(family, member, "GET", "/api/v1/calendar/feed-links"),
        403,
        problemTypes.forbidden,
      );
      expectProblem(
        await call(family, member, "DELETE", `/api/v1/calendar/feed-links/${admin.member.id}`),
        403,
        problemTypes.forbidden,
      );
    }
    await feedOf(family, link);
  });
});

describe("the feed's limits", () => {
  it("refuse an address its 21st wrong link in a minute, then every feed request for 15 minutes", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    const link = await makeLink(family, parent);
    const remoteAddress = "203.0.113.7";
    const wrong = pathOf(link).replace(/_.{43}/, `_${"A".repeat(43)}`);

    for (let attempt = 0; attempt < WRONG_LINKS_PER_MINUTE; attempt += 1) {
      expectProblem(await fetchFeed(family, wrong, { remoteAddress }), 404, problemTypes.notFound);
    }
    const blocked = await fetchFeed(family, wrong, { remoteAddress });
    expectProblem(blocked, 429, problemTypes.rateLimited);
    expect(blocked.headers["retry-after"]).toBe(String(ADDRESS_BLOCK_MS / 1000));

    family.clock.advance({ minutes: 10 });
    const valid = await fetchFeed(family, pathOf(link), { remoteAddress });
    expectProblem(valid, 429, problemTypes.rateLimited);
    expect(valid.headers["retry-after"]).toBe(String(5 * 60));
    // Another address isn't refused.
    await feedOf(family, link);

    family.clock.advance({ minutes: 5 });
    expect((await fetchFeed(family, pathOf(link), { remoteAddress })).statusCode).toBe(200);
  });

  it("let a link be fetched 60 times an hour, 304s too, then answer 429 with Retry-After", async () => {
    const family = await newFamily();
    const { parent } = await household(family);
    const link = await makeLink(family, parent);
    const first = await fetchFeed(family, pathOf(link));
    expect(first.statusCode).toBe(200);
    const etag = String(first.headers.etag);

    for (let fetch = 1; fetch < FETCHES_PER_HOUR; fetch += 1) {
      const response = await fetchFeed(family, pathOf(link), {
        headers: fetch % 2 === 0 ? { "if-none-match": etag } : {},
      });
      expect(response.statusCode).toBe(fetch % 2 === 0 ? 304 : 200);
    }
    const over = await fetchFeed(family, pathOf(link));
    expectProblem(over, 429, problemTypes.rateLimited);
    expect(over.headers["retry-after"]).toBe("3600");

    // Another member's link has its own count.
    await feedOf(
      family,
      await makeLink(family, await family.makeSignedInMember({ role: "child" })),
    );

    family.clock.advance({ minutes: 60 });
    await feedOf(family, link);
  });
});
