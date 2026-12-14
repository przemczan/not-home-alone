import { randomUUID } from "node:crypto";
import {
  CALENDAR_MODULE_KEY,
  calendarCommentAddedEvent,
  calendarCommentDeletedEvent,
  mentionToken,
  problemMediaType,
  problemTypes,
  type CalendarComment,
  type CalendarCommentList,
  type CalendarEvent,
  type NotificationPage,
  type Permission,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { calendarModule } from "../../index.ts";

// Comments on calendar events and their mentions (docs/calendar/spec.md, Comments), on the same
// family set-up as calendar-routes.test.ts.

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface CalendarFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
  /** The items of every notification the module withdrew, in order. */
  readonly withdrawn: string[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A family whose calendar records what it publishes and the notifications it withdraws. */
async function calendarFamily(): Promise<CalendarFamily> {
  const published: Published[] = [];
  const withdrawn: string[] = [];
  const recording: ModuleFactory = (platform) =>
    calendarModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
      notifications: {
        ...platform.notifications,
        withdraw(request) {
          if (request.itemId !== undefined) withdrawn.push(request.itemId);
          platform.notifications.withdraw(request);
        },
      },
    });
  const others = instanceModules.filter((module) => module !== calendarModule);
  const family = await makeFamily({ modules: [...others, recording] });
  families.push(family);
  return { ...family, published, withdrawn };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

const eventsUrl = "/api/v1/calendar/events";
const at = (occurrence?: string): string =>
  occurrence === undefined ? "" : `?occurrence=${occurrence}`;

const calls = {
  create: (payload: object): Call => ({ method: "POST", url: eventsUrl, payload }),
  change: (eventId: string, payload: object): Call => ({
    method: "PATCH",
    url: `${eventsUrl}/${eventId}`,
    payload,
  }),
  deleteEvent: (eventId: string, scope?: "this" | "series", occurrence?: string): Call => {
    const query = [
      ...(scope === undefined ? [] : [`scope=${scope}`]),
      ...(occurrence === undefined ? [] : [`occurrence=${occurrence}`]),
    ].join("&");
    return { method: "DELETE", url: `${eventsUrl}/${eventId}${query === "" ? "" : `?${query}`}` };
  },
  comments: (eventId: string, occurrence?: string): Call => ({
    method: "GET",
    url: `${eventsUrl}/${eventId}/comments${at(occurrence)}`,
  }),
  comment: (eventId: string, body: unknown, occurrence?: string): Call => ({
    method: "POST",
    url: `${eventsUrl}/${eventId}/comments${at(occurrence)}`,
    payload: { body },
  }),
  deleteComment: (eventId: string, commentId: string): Call => ({
    method: "DELETE",
    url: `${eventsUrl}/${eventId}/comments/${commentId}`,
  }),
};

/** Every comment route on one event and one of its comments. */
function everyCommentRoute(eventId: string, commentId: string): Call[] {
  return [
    calls.comments(eventId),
    calls.comment(eventId, "Hi"),
    calls.deleteComment(eventId, commentId),
  ];
}

async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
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

const timed = {
  title: "Swimming",
  allDay: false,
  start: "2026-03-10T17:00",
  end: "2026-03-10T18:00",
};

/** Five daily occurrences from 2 March at 09:00 in Warsaw. */
const fiveDays = {
  title: "Breakfast",
  allDay: false,
  start: "2026-03-02T09:00",
  end: "2026-03-02T09:30",
  timeZone: "Europe/Warsaw",
  repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 5 } },
};

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object = timed,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(call(family, member, calls.create(payload)), 201);
}

/** Changes the occurrence with the key alone, keeping its key. */
async function changedOne(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  occurrence: string,
  changes: object,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(
    call(family, member, calls.change(eventId, { scope: "this", occurrence, changes })),
  );
}

async function commented(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  body: string,
  occurrence?: string,
): Promise<CalendarComment> {
  return answered<CalendarComment>(
    call(family, member, calls.comment(eventId, body, occurrence)),
    201,
  );
}

async function commentsOn(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  occurrence?: string,
): Promise<CalendarComment[]> {
  return (
    await answered<CalendarCommentList>(call(family, member, calls.comments(eventId, occurrence)))
  ).comments;
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, admin, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [CALENDAR_MODULE_KEY]: permission } },
    }),
  );
}

async function removeMember(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  await noContent(
    call(family, admin, { method: "DELETE", url: `/api/v1/members/${member.member.id}` }),
  );
}

/** The member's calendar mention notifications. */
async function mentionsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<NotificationPage["notifications"]> {
  const page = await answered<NotificationPage>(
    call(family, member, { method: "GET", url: "/api/v1/notifications" }),
  );
  return page.notifications.filter((each) => each.type === `${CALENDAR_MODULE_KEY}.mentioned`);
}

function mention(member: SignedInTestMember): string {
  return mentionToken(member.member.id);
}

function commentCount(family: Family): number {
  return (
    family.database.sqlite
      .prepare<[], { n: number }>("SELECT count(*) AS n FROM calendar_event_comments")
      .get()?.n ?? 0
  );
}

/**
 * A family with an admin Parent, a second Parent and two Children, all with their role's default:
 * a Child has view, so comments but makes no event.
 */
async function household(): Promise<{
  family: CalendarFamily;
  admin: SignedInTestMember;
  parent: SignedInTestMember;
  child: SignedInTestMember;
  sibling: SignedInTestMember;
}> {
  const family = await calendarFamily();
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Ewa" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  const sibling = await family.makeSignedInMember({ role: "child", displayName: "Kuba" });
  return { family, admin, parent, child, sibling };
}

describe("comments", () => {
  it("are added and listed by a Child with view, trimmed, oldest first, and deleted", async () => {
    const { family, parent, child } = await household();
    const event = await made(family, parent);
    family.clock.advance({ minutes: 1 });

    const childs = await commented(family, child, event.id, "  On my way \n");
    expect(childs).toEqual({
      id: expect.any(String),
      eventId: event.id,
      occurrence: null,
      authorId: child.member.id,
      body: "On my way",
      createdAt: family.clock.now().toISOString(),
    });
    family.clock.advance({ minutes: 1 });
    const parents = await commented(family, parent, event.id, `Thanks ${mention(child)}`);

    expect(await commentsOn(family, child, event.id)).toEqual([childs, parents]);
    expect(await commentsOn(family, parent, event.id)).toEqual([childs, parents]);

    await noContent(call(family, child, calls.deleteComment(event.id, childs.id)));
    expect(await commentsOn(family, parent, event.id)).toEqual([parents]);
  });

  it("refuse a member with none on the calendar", async () => {
    const { family, admin, parent, child } = await household();
    const event = await made(family, parent);
    const comment = await commented(family, parent, event.id, "Hello");
    await setPermission(family, admin, child, "none");

    for (const request of everyCommentRoute(event.id, comment.id)) {
      expectProblem(await call(family, child, request), 403, problemTypes.modulePermissionTooLow);
    }
    expect(await commentsOn(family, parent, event.id)).toEqual([comment]);
  });

  it("of another member's private event are not found, nor is a comment on another event or none", async () => {
    const { family, admin, parent, child } = await household();
    await setPermission(family, admin, child, "edit");
    const hidden = await made(family, child, { ...timed, private: true });
    const comment = await commented(family, child, hidden.id, "Note to self");
    const shared = await made(family, parent);

    for (const member of [parent, admin]) {
      for (const request of everyCommentRoute(hidden.id, comment.id)) {
        expectProblem(await call(family, member, request), 404, problemTypes.notFound);
      }
    }
    for (const request of [
      calls.deleteComment(shared.id, comment.id),
      calls.deleteComment(shared.id, randomUUID()),
      calls.comments(randomUUID()),
      calls.comment(randomUUID(), "Hi"),
    ]) {
      expectProblem(await call(family, admin, request), 404, problemTypes.notFound);
    }
    expect(await commentsOn(family, child, hidden.id)).toEqual([comment]);
  });

  it("refuse an empty or too long body, saving nothing", async () => {
    const { family, parent } = await household();
    const event = await made(family, parent);

    for (const body of ["", "   \n ", "x".repeat(2001)]) {
      expectProblem(
        await call(family, parent, calls.comment(event.id, body)),
        422,
        problemTypes.validationFailed,
      );
    }
    expect(await commentsOn(family, parent, event.id)).toEqual([]);
    const longest = await commented(family, parent, event.id, ` ${"x".repeat(2000)} `);
    expect(longest.body).toHaveLength(2000);
    expect(await commentsOn(family, parent, event.id)).toEqual([longest]);
  });

  it("refuse a mention of someone who isn't a member, saving and telling nothing", async () => {
    const { family, parent, child } = await household();
    const event = await made(family, parent);
    const stranger = await (await calendarFamily()).makeSignedInMember({ role: "parent" });
    family.published.splice(0);

    for (const memberId of [randomUUID(), stranger.member.id]) {
      expectProblem(
        await call(
          family,
          parent,
          calls.comment(event.id, `${mention(child)} and ${mentionToken(memberId)}`),
        ),
        422,
        problemTypes.unknownMention,
      );
    }
    expect(await commentsOn(family, parent, event.id)).toEqual([]);
    expect(commentCount(family)).toBe(0);
    expect(await mentionsOf(family, child)).toEqual([]);
    expect(family.published).toEqual([]);
  });

  it("are deleted by their author, a Parent or an admin, never by another Child", async () => {
    const { family, admin, parent, child, sibling } = await household();
    const event = await made(family, parent);
    const byChild = async (): Promise<CalendarComment> =>
      commented(family, child, event.id, "Mine");

    const first = await byChild();
    expectProblem(
      await call(family, sibling, calls.deleteComment(event.id, first.id)),
      403,
      problemTypes.forbidden,
    );
    expect(await commentsOn(family, parent, event.id)).toEqual([first]);
    for (const member of [child, parent, admin]) {
      const comment = member === child ? first : await byChild();
      await noContent(call(family, member, calls.deleteComment(event.id, comment.id)));
      expectProblem(
        await call(family, member, calls.deleteComment(event.id, comment.id)),
        404,
        problemTypes.notFound,
      );
    }
    expect(await commentsOn(family, parent, event.id)).toEqual([]);
  });

  it("answer module-switched-off while the calendar is off, and are kept for when it is on", async () => {
    const { family, admin, parent } = await household();
    const event = await made(family, parent);
    const comment = await commented(family, parent, event.id, "Kept");
    const switchTo = async (on: boolean): Promise<void> => {
      await answered(
        call(family, admin, {
          method: "PUT",
          url: `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`,
          payload: { on },
        }),
      );
    };

    await switchTo(false);
    for (const request of everyCommentRoute(event.id, comment.id)) {
      expectProblem(await call(family, admin, request), 404, problemTypes.moduleSwitchedOff);
    }

    await switchTo(true);
    expect(await commentsOn(family, parent, event.id)).toEqual([comment]);
  });
});

describe("comments' live events", () => {
  it("reach everyone with view for a shared event, and only the owner for a private one", async () => {
    const { family, admin, parent, child } = await household();
    await setPermission(family, admin, child, "edit");
    const shared = await made(family, parent);
    const hidden = await made(family, child, { ...timed, private: true });
    family.published.splice(0);

    const onShared = await commented(family, child, shared.id, "Hi");
    await noContent(call(family, parent, calls.deleteComment(shared.id, onShared.id)));
    const onHidden = await commented(family, child, hidden.id, "Me");
    await noContent(call(family, child, calls.deleteComment(hidden.id, onHidden.id)));
    // Reads and refused comments publish nothing.
    await commentsOn(family, parent, shared.id);
    expectProblem(
      await call(family, parent, calls.comment(shared.id, "")),
      422,
      problemTypes.validationFailed,
    );

    const toModule: PublishOptions = { audience: { kind: "module" } };
    const toOwner: PublishOptions = { audience: { kind: "members", memberIds: [child.member.id] } };
    expect(family.published).toEqual([
      {
        event: { type: calendarCommentAddedEvent.type, eventId: shared.id, commentId: onShared.id },
        options: toModule,
      },
      {
        event: {
          type: calendarCommentDeletedEvent.type,
          eventId: shared.id,
          commentId: onShared.id,
        },
        options: toModule,
      },
      {
        event: { type: calendarCommentAddedEvent.type, eventId: hidden.id, commentId: onHidden.id },
        options: toOwner,
      },
      {
        event: {
          type: calendarCommentDeletedEvent.type,
          eventId: hidden.id,
          commentId: onHidden.id,
        },
        options: toOwner,
      },
    ]);
  });
});

describe("mentions", () => {
  it("tell each mentioned member who sees the event once, never the author nor one with none", async () => {
    const { family, admin, parent, child, sibling } = await household();
    const event = await made(family, parent, { ...timed, title: "Dentist" });
    await setPermission(family, admin, sibling, "none");

    const comment = await commented(
      family,
      parent,
      event.id,
      `Secret plan ${mention(child)} ${mention(parent)} ${mention(sibling)} and ${mention(child)}`,
    );

    const told = await mentionsOf(family, child);
    expect(told).toEqual([
      expect.objectContaining({
        type: "calendar.mentioned",
        moduleKey: CALENDAR_MODULE_KEY,
        itemId: comment.id,
        titleKey: "notifications.mentioned.title",
        bodyKey: "notifications.mentioned.body",
        params: { authorName: "Ewa", eventTitle: "Dentist" },
        link: `/calendar/events/${event.id}`,
      }),
    ]);
    expect(JSON.stringify(told[0]?.params)).not.toContain("Secret plan");
    expect(await mentionsOf(family, parent)).toEqual([]);
    await setPermission(family, admin, sibling, "view");
    expect(await mentionsOf(family, sibling)).toEqual([]);
    expect(await mentionsOf(family, admin)).toEqual([]);
  });

  it("on a private event tell nobody, as only its owner sees it", async () => {
    const { family, admin, parent, child } = await household();
    await setPermission(family, admin, child, "edit");
    const hidden = await made(family, child, { ...timed, private: true });

    await commented(family, child, hidden.id, `Ask ${mention(parent)} and ${mention(admin)}`);

    expect(await mentionsOf(family, parent)).toEqual([]);
    expect(await mentionsOf(family, admin)).toEqual([]);
  });

  it("are taken back once the comment is deleted", async () => {
    const { family, parent, child, sibling } = await household();
    const event = await made(family, parent);
    const comment = await commented(
      family,
      parent,
      event.id,
      `${mention(child)} ${mention(sibling)}`,
    );
    const kept = await commented(family, parent, event.id, mention(child));

    await noContent(call(family, parent, calls.deleteComment(event.id, comment.id)));

    expect((await mentionsOf(family, child)).map((each) => each.itemId)).toEqual([kept.id]);
    expect(await mentionsOf(family, sibling)).toEqual([]);
  });

  it("are taken back once the series is deleted, its comments with it", async () => {
    const { family, parent, child } = await household();
    const series = await made(family, parent, fiveDays);
    await changedOne(family, parent, series.id, "2026-03-04T09:00", { title: "Brunch" });
    await commented(family, parent, series.id, mention(child));
    await commented(family, parent, series.id, `Again ${mention(child)}`, "2026-03-04T09:00");
    expect(await mentionsOf(family, child)).toHaveLength(2);

    await noContent(call(family, parent, calls.deleteEvent(series.id, "series")));

    expect(await mentionsOf(family, child)).toEqual([]);
    expect(commentCount(family)).toBe(0);
    expectProblem(
      await call(family, parent, calls.comments(series.id)),
      404,
      problemTypes.notFound,
    );
  });

  it("are taken back once a changed occurrence is deleted with its comments, the series' kept", async () => {
    const { family, parent, child } = await household();
    const series = await made(family, parent, fiveDays);
    await changedOne(family, parent, series.id, "2026-03-04T09:00", { title: "Brunch" });
    const onSeries = await commented(family, parent, series.id, mention(child));
    const onChanged = await commented(
      family,
      parent,
      series.id,
      `Brunch ${mention(child)}`,
      "2026-03-04T09:00",
    );
    const mentioned = (await mentionsOf(family, child)).map((each) => each.itemId);
    expect(mentioned).toHaveLength(2);
    expect(new Set(mentioned)).toEqual(new Set([onSeries.id, onChanged.id]));

    await noContent(call(family, parent, calls.deleteEvent(series.id, "this", "2026-03-04T09:00")));

    expect(family.withdrawn).toEqual([onChanged.id]);
    expect((await mentionsOf(family, child)).map((each) => each.itemId)).toEqual([onSeries.id]);
    expect(await commentsOn(family, parent, series.id)).toEqual([onSeries]);
    expectProblem(
      await call(family, parent, calls.comments(series.id, "2026-03-04T09:00")),
      404,
      problemTypes.notFound,
    );
  });

  it("of a removed member's private events go with them, their shared comments staying", async () => {
    const { family, admin, parent, child } = await household();
    const hidden = await made(family, parent, { ...timed, private: true });
    const onHidden = await commented(family, parent, hidden.id, `Ask ${mention(child)}`);
    const shared = await made(family, admin);
    const onShared = await commented(family, parent, shared.id, `Hi ${mention(child)}`);
    family.withdrawn.splice(0);

    await removeMember(family, admin, parent);

    expect(family.withdrawn).toContain(onHidden.id);
    expect(family.withdrawn).not.toContain(onShared.id);
    expect(commentCount(family)).toBe(1);
    expect(await commentsOn(family, admin, shared.id)).toEqual([onShared]);
    expect((await mentionsOf(family, child)).map((each) => each.itemId)).toEqual([onShared.id]);
  });
});

describe("comments on a repeating event", () => {
  // The family's clock starts on Sunday 2026-03-01; the series runs 2 to 6 March.
  const changedKey = "2026-03-04T09:00";

  it("on the series stay on its plain occurrences when one is changed, which starts with its own", async () => {
    const { family, parent, child, sibling } = await household();
    const series = await made(family, parent, fiveDays);
    const onSeries = await commented(family, child, series.id, "Every day?", "2026-03-03T09:00");
    expect(onSeries).toMatchObject({ eventId: series.id, occurrence: null });

    await changedOne(family, parent, series.id, changedKey, { title: "Brunch" });

    expect(await commentsOn(family, parent, series.id)).toEqual([onSeries]);
    for (const plain of ["2026-03-02T09:00", "2026-03-05T09:00", "2026-03-06T09:00"]) {
      expect(await commentsOn(family, parent, series.id, plain)).toEqual([onSeries]);
    }
    expect(await commentsOn(family, parent, series.id, changedKey)).toEqual([]);

    const onChanged = await commented(family, child, series.id, "Brunch!", changedKey);
    expect(onChanged).toMatchObject({ eventId: series.id, occurrence: changedKey });
    expect(await commentsOn(family, parent, series.id, changedKey)).toEqual([onChanged]);
    expect(await commentsOn(family, parent, series.id, "2026-03-05T09:00")).toEqual([onSeries]);

    // Another Child deletes a comment on a changed occurrence no more than one on the series.
    expectProblem(
      await call(family, sibling, calls.deleteComment(series.id, onChanged.id)),
      403,
      problemTypes.forbidden,
    );
    await noContent(call(family, child, calls.deleteComment(series.id, onChanged.id)));
    expect(await commentsOn(family, parent, series.id, changedKey)).toEqual([]);
  });

  it("answer not-found for a key off the schedule", async () => {
    const { family, parent } = await household();
    const series = await made(family, parent, fiveDays);

    for (const request of [
      calls.comments(series.id, "2026-03-07T09:00"),
      calls.comment(series.id, "Hi", "2026-03-04T10:00"),
    ]) {
      expectProblem(await call(family, parent, request), 404, problemTypes.notFound);
    }
    expect(commentCount(family)).toBe(0);
  });

  it("link a mention to the changed occurrence, or to the series' next plain one", async () => {
    const { family, parent, child } = await household();
    const series = await made(family, parent, fiveDays);
    await changedOne(family, parent, series.id, "2026-03-02T09:00", { title: "Brunch" });

    const onChanged = await commented(
      family,
      parent,
      series.id,
      mention(child),
      "2026-03-02T09:00",
    );
    const onSeries = await commented(family, parent, series.id, mention(child), changedKey);

    const links = new Map(
      (await mentionsOf(family, child)).map((each) => [each.itemId, each.link]),
    );
    expect(links.get(onChanged.id)).toBe(
      `/calendar/events/${series.id}?at=${encodeURIComponent("2026-03-02T09:00")}`,
    );
    expect(links.get(onSeries.id)).toBe(
      `/calendar/events/${series.id}?at=${encodeURIComponent("2026-03-03T09:00")}`,
    );
  });
});
