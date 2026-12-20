import { randomUUID } from "node:crypto";
import {
  LOCATION_MODULE_KEY,
  memberShownEvent,
  problemTypes,
  type LocationSharing,
  type TemporaryShare,
} from "@nothomealone/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { locationSharingPeriods } from "../sqlite/schema.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationFamily,
  locationNotificationsOf,
  type Call,
  type LocationFamily,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(closeLocationFamilies);

interface SharingChange {
  readonly shareWith?: readonly string[];
  readonly pausedUntil?: string | null;
  readonly stopped?: boolean;
  readonly checkInRecipients?: readonly string[];
}

const calls = {
  getSharing: (): Call => ({ method: "GET", url: "/api/v1/location/sharing" }),
  changeSharing: (change: SharingChange = {}): Call => ({
    method: "PUT",
    url: "/api/v1/location/sharing",
    payload: {
      shareWith: change.shareWith ?? [],
      pausedUntil: change.pausedUntil ?? null,
      stopped: change.stopped ?? false,
      checkInRecipients: change.checkInRecipients ?? [],
    },
  }),
  createTemporaryShare: (memberIds: readonly string[], until: string | null): Call => ({
    method: "POST",
    url: "/api/v1/location/temporary-shares",
    payload: { memberIds, until },
  }),
  deleteTemporaryShare: (shareId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/location/temporary-shares/${shareId}`,
  }),
  markNoticeShown: (): Call => ({ method: "POST", url: "/api/v1/location/sharing/notice-shown" }),
  getControl: (childId: string): Call => ({
    method: "GET",
    url: `/api/v1/location/members/${childId}/control`,
  }),
  setControl: (childId: string, decidesOwnLocation: boolean): Call => ({
    method: "PUT",
    url: `/api/v1/location/members/${childId}/control`,
    payload: { decidesOwnLocation },
  }),
};

async function sharingOf(family: Family, member: Sender): Promise<LocationSharing> {
  return answered<LocationSharing>(call(family, member, calls.getSharing()));
}

async function setPermission(
  family: Family,
  by: SignedInTestMember,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
): Promise<void> {
  await expectStatus(
    call(family, by, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [LOCATION_MODULE_KEY]: permission } },
    }),
    200,
  );
}

/** Signs the member in once more, on a device they say is shared; answers that session's cookie. */
async function signInOnSharedDevice(
  family: Family,
  member: SignedInTestMember,
): Promise<{ readonly cookie: string }> {
  const response = await family.app.inject({
    method: "POST",
    url: "/api/v1/session",
    headers: apiHeaders,
    remoteAddress: family.nextAddress(),
    payload: { username: member.member.username, password: MEMBER_PASSWORD, sharedDevice: true },
  });
  expect(response.statusCode, response.body).toBe(200);
  return { cookie: sessionCookieHeader(sessionTokenOf(response) ?? "") };
}

/** An hour after the family's fake clock, which stands still. */
function inAnHour(family: Family): string {
  return new Date(family.clock.now().getTime() + 60 * 60 * 1000).toISOString();
}

function anHourAgo(family: Family): string {
  return new Date(family.clock.now().getTime() - 60 * 60 * 1000).toISOString();
}

describe("GET /api/v1/location/sharing", () => {
  it("answers the defaults, with decidesOwnLocation for a Child only", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    const defaults = {
      shareWith: [],
      pausedUntil: null,
      stopped: false,
      temporaryShares: [],
      checkInRecipients: [],
      noticeShown: false,
      historyDays: 7,
    };
    expect(await sharingOf(family, parent)).toEqual({
      ...defaults,
      membersWithAccess: [child.member.id],
    });
    expect(await sharingOf(family, child)).toEqual({
      ...defaults,
      decidesOwnLocation: false,
      membersWithAccess: [parent.member.id],
    });
  });

  it("lists as membersWithAccess the other members with view or edit, not those with none", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewOnly = await family.makeSignedInMember({ role: "child" });
    const withNone = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, parent, viewOnly, "view");
    await setPermission(family, parent, withNone, "none");

    expect(await sharingOf(family, parent)).toEqual(
      expect.objectContaining({ membersWithAccess: [viewOnly.member.id] }),
    );
  });
});

describe("PUT /api/v1/location/sharing", () => {
  it("saves whom a Parent shares with and their check-in recipients, telling only the new viewer", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    family.published.length = 0;

    const saved = await answered<LocationSharing>(
      call(
        family,
        parent,
        calls.changeSharing({
          shareWith: [viewer.member.id],
          checkInRecipients: [viewer.member.id, other.member.id],
        }),
      ),
    );

    expect(saved).toEqual({
      shareWith: [viewer.member.id],
      pausedUntil: null,
      stopped: false,
      temporaryShares: [],
      checkInRecipients: [viewer.member.id, other.member.id],
      noticeShown: false,
      historyDays: 7,
      membersWithAccess: expect.arrayContaining([viewer.member.id, other.member.id]),
    });
    expect(await sharingOf(family, parent)).toEqual(saved);
    expect(family.published).toEqual([
      {
        event: { type: memberShownEvent.type, memberId: parent.member.id },
        options: { audience: { kind: "members", memberIds: [viewer.member.id] } },
      },
    ]);
  });

  it("keeps a pause to come, drops one that passed, and lets a stop clear it", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const until = inAnHour(family);

    const paused = await answered<LocationSharing>(
      call(family, parent, calls.changeSharing({ pausedUntil: until })),
    );
    expect(paused).toEqual(expect.objectContaining({ pausedUntil: until, stopped: false }));

    const past = await answered<LocationSharing>(
      call(family, parent, calls.changeSharing({ pausedUntil: anHourAgo(family) })),
    );
    expect(past).toEqual(expect.objectContaining({ pausedUntil: null, stopped: false }));

    const stopped = await answered<LocationSharing>(
      call(family, parent, calls.changeSharing({ pausedUntil: until, stopped: true })),
    );
    expect(stopped).toEqual(expect.objectContaining({ pausedUntil: null, stopped: true }));
    expect(await sharingOf(family, parent)).toEqual(stopped);
  });

  it("refuses the caller, an unknown member, or one with none on location", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, parent, child, "none");
    const unknown = randomUUID();

    for (const memberId of [parent.member.id, unknown, child.member.id]) {
      const shared = await call(family, parent, calls.changeSharing({ shareWith: [memberId] }));
      expectProblem(shared, 422, problemTypes.locationMemberNotAllowed);
      expect(shared.json<{ reasons: string[] }>().reasons).toEqual([memberId]);
      expectProblem(
        await call(family, parent, calls.changeSharing({ checkInRecipients: [memberId] })),
        422,
        problemTypes.locationMemberNotAllowed,
      );
    }
    expect(await sharingOf(family, parent)).toEqual(
      expect.objectContaining({ shareWith: [], checkInRecipients: [] }),
    );
  });

  it("keeps a member already named who was set to none, so the settings as read save again", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "parent" });
    const named = { shareWith: [viewer.member.id], checkInRecipients: [viewer.member.id] };
    await expectStatus(call(family, parent, calls.changeSharing(named)), 200);
    await setPermission(family, parent, viewer, "none");

    const stopped = await answered<LocationSharing>(
      call(family, parent, calls.changeSharing({ ...named, stopped: true })),
    );

    expect(stopped).toEqual(expect.objectContaining({ ...named, stopped: true }));
  });

  it("refuses a Child without control a pause or stop, and leaves the Parents out of shareWith", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const sibling = await family.makeSignedInMember({ role: "child" });

    expectProblem(
      await call(family, child, calls.changeSharing({ pausedUntil: inAnHour(family) })),
      403,
      problemTypes.childWithoutControl,
    );
    expectProblem(
      await call(family, child, calls.changeSharing({ stopped: true })),
      403,
      problemTypes.childWithoutControl,
    );

    const saved = await answered<LocationSharing>(
      call(
        family,
        child,
        calls.changeSharing({
          shareWith: [parent.member.id, sibling.member.id],
          checkInRecipients: [parent.member.id],
        }),
      ),
    );
    expect(saved).toEqual({
      shareWith: [sibling.member.id],
      pausedUntil: null,
      stopped: false,
      temporaryShares: [],
      checkInRecipients: [parent.member.id],
      decidesOwnLocation: false,
      noticeShown: false,
      historyDays: 7,
      membersWithAccess: expect.arrayContaining([parent.member.id, sibling.member.id]),
    });
  });

  it("refuses a member with view only, as an edit route", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, parent, child, "view");

    expect((await call(family, child, calls.getSharing())).statusCode).toBe(200);
    expectProblem(
      await call(family, child, calls.changeSharing()),
      403,
      problemTypes.modulePermissionTooLow,
    );
  });
});

describe("a shared device's session", () => {
  it("can't share with anyone new, by settings or for a while, but may stop sharing with someone", async () => {
    const family = await locationFamily();
    const viewer = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    // Not an admin: an admin's sign-in asks for a second factor.
    const parent = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "child" });
    await answered(call(family, parent, calls.changeSharing({ shareWith: [viewer.member.id] })));
    const shared = await signInOnSharedDevice(family, parent);

    expectProblem(
      await call(
        family,
        shared,
        calls.changeSharing({ shareWith: [viewer.member.id, other.member.id] }),
      ),
      403,
      problemTypes.sharedDevice,
    );
    expectProblem(
      await call(family, shared, calls.createTemporaryShare([other.member.id], inAnHour(family))),
      403,
      problemTypes.sharedDevice,
    );
    expect(await sharingOf(family, parent)).toEqual(
      expect.objectContaining({ shareWith: [viewer.member.id], temporaryShares: [] }),
    );

    const removed = await answered<LocationSharing>(
      call(family, shared, calls.changeSharing({ shareWith: [] })),
    );
    expect(removed.shareWith).toEqual([]);
  });
});

describe("temporary shares", () => {
  it("starts one, lists it, and ends it for its owner only", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "child" });
    const until = inAnHour(family);

    const share = await answered<TemporaryShare>(
      call(family, parent, calls.createTemporaryShare([viewer.member.id], until)),
      201,
    );
    expect(share).toEqual({
      id: expect.any(String),
      memberIds: [viewer.member.id],
      from: family.clock.now().toISOString(),
      until,
    });
    expect((await sharingOf(family, parent)).temporaryShares).toEqual([share]);

    await expectStatus(call(family, viewer, calls.deleteTemporaryShare(share.id)), 404);
    await expectStatus(call(family, parent, calls.deleteTemporaryShare(randomUUID())), 404);
    await expectStatus(call(family, parent, calls.deleteTemporaryShare(share.id)), 204);
    expect((await sharingOf(family, parent)).temporaryShares).toEqual([]);
    await expectStatus(call(family, parent, calls.deleteTemporaryShare(share.id)), 404);
  });

  it("starts one until the caller stops it", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "parent" });

    const share = await answered<TemporaryShare>(
      call(family, parent, calls.createTemporaryShare([viewer.member.id], null)),
      201,
    );
    expect(share.until).toBeNull();
  });

  it("refuses an end that passed, and a member who can't be shared with", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const viewer = await family.makeSignedInMember({ role: "child" });

    expectProblem(
      await call(family, parent, calls.createTemporaryShare([viewer.member.id], anHourAgo(family))),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.createTemporaryShare([parent.member.id], null)),
      422,
      problemTypes.locationMemberNotAllowed,
    );
    expect((await sharingOf(family, parent)).temporaryShares).toEqual([]);
  });
});

describe("POST /api/v1/location/sharing/notice-shown", () => {
  it("refuses a browser's session and records it from the app's", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(
      await call(family, parent, calls.markNoticeShown()),
      403,
      problemTypes.mobileAppOnly,
    );
    expect((await sharingOf(family, parent)).noticeShown).toBe(false);

    const app = { bearer: await family.signInApp(parent) };
    await expectStatus(call(family, app, calls.markNoticeShown()), 204);
    await expectStatus(call(family, app, calls.markNoticeShown()), 204);
    expect((await sharingOf(family, parent)).noticeShown).toBe(true);
  });
});

/** The viewers the member's sharing periods lasting now are with. */
function openPeriodViewerIds(family: Family, member: SignedInTestMember): string[] {
  return family.database.db
    .select({ viewerId: locationSharingPeriods.viewerId })
    .from(locationSharingPeriods)
    .where(
      and(
        eq(locationSharingPeriods.memberId, member.member.id),
        isNull(locationSharingPeriods.endedAt),
      ),
    )
    .all()
    .map((row) => row.viewerId);
}

describe("sharing periods", () => {
  it("follow a member added and every change of a member's permission", async () => {
    const family = await locationFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expect(openPeriodViewerIds(family, child)).toEqual([parent.member.id]);

    await setPermission(family, parent, child, "none");
    expect(openPeriodViewerIds(family, child)).toEqual([]);

    await setPermission(family, parent, child, "edit");
    expect(openPeriodViewerIds(family, child)).toEqual([parent.member.id]);

    await setPermission(family, parent, child, "view");
    expect(openPeriodViewerIds(family, child)).toEqual([]);
  });
});

async function controlFamily(): Promise<{
  readonly family: LocationFamily;
  readonly parent: SignedInTestMember;
  readonly otherParent: SignedInTestMember;
  readonly child: SignedInTestMember;
}> {
  const family = await locationFamily();
  const parent = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    displayName: "Dad",
  });
  const otherParent = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  return { family, parent, otherParent, child };
}

describe("GET /api/v1/location/members/:childId/control", () => {
  it("answers a Parent whether the Child decides, as set", async () => {
    const { family, parent, otherParent, child } = await controlFamily();

    expect(await answered(call(family, parent, calls.getControl(child.member.id)))).toEqual({
      decidesOwnLocation: false,
    });
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    expect(await answered(call(family, otherParent, calls.getControl(child.member.id)))).toEqual({
      decidesOwnLocation: true,
    });
  });

  it("is for a Parent, about a Child who is a member", async () => {
    const { family, parent, otherParent, child } = await controlFamily();

    expectProblem(
      await call(family, child, calls.getControl(child.member.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, calls.getControl(otherParent.member.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, calls.getControl(randomUUID())),
      404,
      problemTypes.notFound,
    );
  });
});

describe("PUT /api/v1/location/members/:childId/control", () => {
  it("is for a Parent, about a Child who is a member", async () => {
    const { family, parent, otherParent, child } = await controlFamily();

    expectProblem(
      await call(family, child, calls.setControl(child.member.id, true)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, calls.setControl(otherParent.member.id, true)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, calls.setControl(randomUUID(), true)),
      404,
      problemTypes.notFound,
    );
    expect((await sharingOf(family, child)).decidesOwnLocation).toBe(false);
  });

  it("hands control over, keeping the Child sharing with the Parents and telling the other Parents", async () => {
    const { family, parent, otherParent, child } = await controlFamily();

    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);

    const sharing = await sharingOf(family, child);
    expect(sharing.decidesOwnLocation).toBe(true);
    expect([...sharing.shareWith].toSorted()).toEqual(
      [parent.member.id, otherParent.member.id].toSorted(),
    );
    expect(await locationNotificationsOf(family, otherParent)).toEqual([
      expect.objectContaining({
        type: "location.control-handed-over",
        params: { parentName: "Dad", childName: "Ola" },
      }),
    ]);
    expect(await locationNotificationsOf(family, parent)).toEqual([]);
    expect(await locationNotificationsOf(family, child)).toEqual([]);

    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    expect(await locationNotificationsOf(family, otherParent)).toHaveLength(1);
  });

  it("takes control back, clearing the Child's pause and stop and telling the Child and other Parents", async () => {
    const { family, parent, otherParent, child } = await controlFamily();
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    await answered(
      call(family, child, calls.changeSharing({ pausedUntil: inAnHour(family), stopped: true })),
    );
    expect((await sharingOf(family, child)).stopped).toBe(true);

    await expectStatus(call(family, parent, calls.setControl(child.member.id, false)), 204);

    expect(await sharingOf(family, child)).toEqual(
      expect.objectContaining({ decidesOwnLocation: false, pausedUntil: null, stopped: false }),
    );
    expect(await locationNotificationsOf(family, child)).toEqual([
      expect.objectContaining({ type: "location.control-taken-back" }),
    ]);
    expect(
      (await locationNotificationsOf(family, otherParent)).map((each) => each.type).toSorted(),
    ).toEqual(["location.control-handed-over", "location.control-taken-back"]);
    expect(await locationNotificationsOf(family, parent)).toEqual([]);
  });
});
