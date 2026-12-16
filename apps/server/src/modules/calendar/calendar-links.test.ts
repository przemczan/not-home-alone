import {
  CALENDAR_MODULE_KEY,
  calendarEventSchema,
  type CalendarEvent,
  type Permission,
  type ResolvedLink,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { LinkProbe } from "../../test-support/link-probe-module.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

interface LinkingFamily {
  readonly family: Family;
  readonly probe: LinkProbe;
  readonly admin: SignedInTestMember;
  readonly owner: SignedInTestMember;
  readonly other: SignedInTestMember;
}

/** A family on the instance's modules and the link probe, which stands in for a module that links. */
async function linkingFamily(): Promise<LinkingFamily> {
  const probe = new LinkProbe();
  const family = await makeFamily({ modules: [...instanceModules, probe.module] });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const owner = await family.makeSignedInMember({ role: "parent" });
  const other = await family.makeSignedInMember({ role: "child" });
  return { family, probe, admin, owner, other };
}

async function send(
  { family }: LinkingFamily,
  member: SignedInTestMember,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: object,
): Promise<unknown> {
  const response = await family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response.body === "" ? undefined : response.json();
}

const eventsUrl = "/api/v1/calendar/events";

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

async function makeEvent(
  setup: LinkingFamily,
  member: SignedInTestMember,
  payload: object,
): Promise<CalendarEvent> {
  return calendarEventSchema.parse(await send(setup, member, "POST", eventsUrl, payload));
}

async function setPermission(
  setup: LinkingFamily,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await send(setup, setup.admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
    permissions: { [CALENDAR_MODULE_KEY]: permission },
  });
}

function resolveFor(
  { probe }: LinkingFamily,
  member: SignedInTestMember,
  itemId: string,
): ResolvedLink {
  return probe.resolve(
    { memberId: member.member.id, role: member.member.role, isAdmin: member.member.isAdmin },
    { module: CALENDAR_MODULE_KEY, itemId },
  );
}

function available(eventId: string, title: string): ResolvedLink {
  return {
    state: "available",
    module: CALENDAR_MODULE_KEY,
    itemId: eventId,
    title,
    path: `/calendar/events/${eventId}`,
  };
}

const notAvailable: ResolvedLink = { state: "not-available", module: CALENDAR_MODULE_KEY };

describe("links to calendar events", () => {
  it("resolves a shared event to its title and path, for any member", async () => {
    const setup = await linkingFamily();
    const event = await makeEvent(setup, setup.owner, timed);

    for (const member of [setup.owner, setup.other]) {
      expect(resolveFor(setup, member, event.id)).toEqual(available(event.id, "Swimming"));
    }
  });

  it("resolves a private event for its owner alone", async () => {
    const setup = await linkingFamily();
    const event = await makeEvent(setup, setup.owner, { ...timed, private: true });

    expect(resolveFor(setup, setup.owner, event.id)).toEqual(available(event.id, "Swimming"));
    expect(resolveFor(setup, setup.other, event.id)).toEqual(notAvailable);
    // An admin sees no one else's private event either (docs/calendar/spec.md, Who may do what).
    expect(resolveFor(setup, setup.admin, event.id)).toEqual(notAvailable);
  });

  it("answers not-available for a deleted event and an unknown id", async () => {
    const setup = await linkingFamily();
    const event = await makeEvent(setup, setup.owner, timed);

    await send(setup, setup.owner, "DELETE", `${eventsUrl}/${event.id}`);

    expect(resolveFor(setup, setup.other, event.id)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.other, "no-such-event")).toEqual(notAvailable);
  });

  it("answers not-available for a profile birthday, which has no screen of its own", async () => {
    const setup = await linkingFamily();
    await send(setup, setup.owner, "PATCH", `/api/v1/members/${setup.owner.member.id}/profile`, {
      birthday: { day: 14, month: 7, year: 1990 },
    });

    expect(resolveFor(setup, setup.other, `birthday-${setup.owner.member.id}`)).toEqual(
      notAvailable,
    );
  });

  it("keeps resolving a repeating series after one occurrence is changed or deleted", async () => {
    const setup = await linkingFamily();
    const series = await makeEvent(setup, setup.owner, fiveDays);

    await send(setup, setup.owner, "PATCH", `${eventsUrl}/${series.id}`, {
      scope: "this",
      occurrence: "2026-03-03T09:00",
      changes: { title: "Brunch" },
    });
    await send(
      setup,
      setup.owner,
      "DELETE",
      `${eventsUrl}/${series.id}?scope=this&occurrence=2026-03-04T09:00`,
    );
    // The first occurrence goes too, so the link opens the first one left.
    await send(
      setup,
      setup.owner,
      "DELETE",
      `${eventsUrl}/${series.id}?scope=this&occurrence=2026-03-02T09:00`,
    );

    expect(resolveFor(setup, setup.other, series.id)).toEqual(available(series.id, "Breakfast"));
  });

  it("keeps resolving the original series after this and following split it", async () => {
    const setup = await linkingFamily();
    const series = await makeEvent(setup, setup.owner, fiveDays);

    const following = calendarEventSchema.parse(
      await send(setup, setup.owner, "PATCH", `${eventsUrl}/${series.id}`, {
        scope: "following",
        occurrence: "2026-03-04T09:00",
        changes: { title: "Late breakfast" },
      }),
    );
    expect(following.id).not.toBe(series.id);

    expect(resolveFor(setup, setup.other, series.id)).toEqual(available(series.id, "Breakfast"));
    expect(resolveFor(setup, setup.other, following.id)).toEqual(
      available(following.id, "Late breakfast"),
    );
  });

  it("answers not-available to a member whose permission is none, and again when it is back", async () => {
    const setup = await linkingFamily();
    const event = await makeEvent(setup, setup.owner, timed);

    await setPermission(setup, setup.other, "none");
    expect(resolveFor(setup, setup.other, event.id)).toEqual(notAvailable);

    await setPermission(setup, setup.other, "view");
    expect(resolveFor(setup, setup.other, event.id)).toEqual(available(event.id, "Swimming"));
  });

  it("answers switched-off while the calendar is off, and available once it is back on", async () => {
    const setup = await linkingFamily();
    const event = await makeEvent(setup, setup.owner, timed);
    const switchTo = async (on: boolean): Promise<unknown> =>
      send(setup, setup.admin, "PUT", `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`, { on });

    await switchTo(false);
    expect(resolveFor(setup, setup.other, event.id)).toEqual({
      state: "switched-off",
      module: CALENDAR_MODULE_KEY,
    });

    await switchTo(true);
    expect(resolveFor(setup, setup.other, event.id)).toEqual(available(event.id, "Swimming"));
  });
});
