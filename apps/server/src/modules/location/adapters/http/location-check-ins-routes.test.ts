import {
  CHAT_MODULE_KEY,
  chatRoutes,
  LOCATION_MODULE_KEY,
  problemTypes,
  type ChatMessage,
  type CheckIn,
  type Place,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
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
  type LocationFamilyOptions,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(async () => {
  await closeLocationFamilies();
});

const NOW = new Date("2027-03-10T10:00:00.000Z");
/** School's centre, in central Warsaw. */
const SCHOOL = { latitude: 52.2297, longitude: 21.0122 };
/** About a metre of latitude, in degrees. */
const METRE_IN_DEGREES = 1 / 111_320;

interface CheckInFamily extends LocationFamily {
  /** A Parent and an admin, who adds the places. */
  readonly dad: SignedInTestMember;
  readonly mum: SignedInTestMember;
  /** The Child who checks in, from her app. */
  readonly ola: SignedInTestMember;
  readonly olaApp: Sender;
  readonly school: Place;
}

/** Two Parents and a Child, with School as a family place; nobody has listed chat yet. */
async function checkInFamily(options: LocationFamilyOptions = {}): Promise<CheckInFamily> {
  const family = await locationFamily(options);
  family.clock.set(NOW);
  const dad = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    displayName: "Dad",
  });
  const mum = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const ola = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  const olaApp = { bearer: await family.signInApp(ola) };
  const school = await answered<Place>(
    call(family, dad, {
      method: "POST",
      url: "/api/v1/location/places",
      payload: { name: "School", ...SCHOOL, radiusM: 150 },
    }),
    201,
  );
  return { ...family, dad, mum, ola, olaApp, school };
}

/** A check-in of `text` to the members, from the metres north of School given. */
function checkIn(
  recipients: readonly SignedInTestMember[],
  overrides: Partial<CheckIn> & { readonly metresNorth?: number } = {},
): Call {
  const { metresNorth = 0, ...rest } = overrides;
  const payload: CheckIn = {
    text: "arrived",
    recipientIds: recipients.map((each) => each.member.id),
    position: {
      latitude: SCHOOL.latitude + metresNorth * METRE_IN_DEGREES,
      longitude: SCHOOL.longitude,
      accuracyM: 12,
      recordedAt: "2027-03-10T09:59:30.000Z",
    },
    postToChat: false,
    ...rest,
  };
  return { method: "POST", url: "/api/v1/location/check-ins", payload };
}

async function checkInsOf(family: LocationFamily, member: SignedInTestMember) {
  return (await locationNotificationsOf(family, member)).filter(
    (each) => each.type === "location.check-in",
  );
}

async function generalMessagesOf(
  family: LocationFamily,
  member: SignedInTestMember,
): Promise<ChatMessage[]> {
  const { conversations } = chatRoutes.listConversations.responses[200].parse(
    await answered(call(family, member, { method: "GET", url: "/api/v1/chat/conversations" })),
  );
  const general = conversations.find((each) => each.kind === "general");
  if (general === undefined) throw new Error("No General listed");
  return chatRoutes.listMessages.responses[200].parse(
    await answered(
      call(family, member, {
        method: "GET",
        url: `/api/v1/chat/conversations/${general.id}/messages`,
      }),
    ),
  ).messages;
}

/** Nothing of a check-in anywhere: no notification for anyone picked, nothing in General. */
async function expectNothingSent(family: CheckInFamily): Promise<void> {
  expect(await checkInsOf(family, family.mum)).toEqual([]);
  expect(await generalMessagesOf(family, family.mum)).toEqual([]);
}

function setPermission(member: SignedInTestMember, moduleKey: string, permission: string): Call {
  return {
    method: "PUT",
    url: `/api/v1/members/${member.member.id}/permissions`,
    payload: { permissions: { [moduleKey]: permission } },
  };
}

function switchChat(on: boolean): Call {
  return { method: "PUT", url: `/api/v1/modules/${CHAT_MODULE_KEY}/switch`, payload: { on } };
}

describe("the check-in route", () => {
  it("notifies the members picked only, keeping the position and the place in the params", async () => {
    const family = await checkInFamily();

    await expectStatus(call(family, family.olaApp, checkIn([family.mum])), 201);

    expect(await checkInsOf(family, family.mum)).toEqual([
      expect.objectContaining({
        namespace: LOCATION_MODULE_KEY,
        titleKey: "notifications.checkIn.title",
        bodyKey: "notifications.checkIn.atPlace.arrived",
        params: {
          memberName: "Ola",
          text: "arrived",
          latitude: SCHOOL.latitude,
          longitude: SCHOOL.longitude,
          accuracyM: 12,
          recordedAt: "2027-03-10T09:59:30.000Z",
          place: "School",
          placeId: family.school.id,
        },
        link: `/location?member=${family.ola.member.id}`,
      }),
    ]);
    expect(await checkInsOf(family, family.dad)).toEqual([]);
    expect(await checkInsOf(family, family.ola)).toEqual([]);
  });

  it("names no place away from the family's places, with no map file", async () => {
    const family = await checkInFamily();

    await expectStatus(
      call(family, family.olaApp, checkIn([family.mum], { text: "home", metresNorth: 2000 })),
      201,
    );

    const [notification] = await checkInsOf(family, family.mum);
    expect(notification?.bodyKey).toBe("notifications.checkIn.unnamed.home");
    expect(notification?.params).not.toHaveProperty("place");
    expect(notification?.params).not.toHaveProperty("near");
  });

  it.each([
    ["the sender", (family: CheckInFamily) => Promise.resolve(family.ola)],
    [
      "a member with none on location",
      async (family: CheckInFamily) => {
        const kuba = await family.makeSignedInMember({ role: "child", displayName: "Kuba" });
        await expectStatus(
          call(family, family.dad, setPermission(kuba, LOCATION_MODULE_KEY, "none")),
          200,
        );
        return kuba;
      },
    ],
  ])("refuses %s as a recipient, sending nothing", async (_who, recipientOf) => {
    const family = await checkInFamily();
    const refused = await recipientOf(family);

    const response = await call(
      family,
      family.olaApp,
      checkIn([family.mum, refused], { postToChat: true }),
    );

    expectProblem(response, 422, problemTypes.locationMemberNotAllowed);
    expect(response.json<{ reasons: string[] }>().reasons).toEqual([refused.member.id]);
    await expectNothingSent(family);
  });

  it("is the app's only: a browser session is refused", async () => {
    const family = await checkInFamily();

    expectProblem(
      await call(family, family.ola, checkIn([family.mum])),
      403,
      problemTypes.mobileAppOnly,
    );
    expect(await checkInsOf(family, family.mum)).toEqual([]);
  });
});

describe("a check-in posted to the family chat", () => {
  it("posts to General in the sender's language, linked to the place, making General first", async () => {
    const family = await checkInFamily();
    await expectStatus(
      call(family, family.ola, {
        method: "PATCH",
        url: "/api/v1/account/profile",
        payload: { language: "en" },
      }),
      200,
    );

    await expectStatus(
      call(family, family.olaApp, checkIn([family.mum], { postToChat: true })),
      201,
    );

    const [message] = await generalMessagesOf(family, family.dad);
    expect(message).toMatchObject({
      authorId: family.ola.member.id,
      text: "I've arrived · At School",
      link: {
        state: "available",
        module: LOCATION_MODULE_KEY,
        itemId: family.school.id,
        title: "School",
      },
    });
    expect(await checkInsOf(family, family.mum)).toHaveLength(1);
  });

  it("posts the text alone, with no link, away from the family's places, in the instance's language by default", async () => {
    const family = await checkInFamily();

    await expectStatus(
      call(
        family,
        family.olaApp,
        checkIn([family.mum], { text: "on-my-way", metresNorth: 2000, postToChat: true }),
      ),
      201,
    );

    const [message] = await generalMessagesOf(family, family.dad);
    expect(message).toMatchObject({ text: "Jestem w drodze", link: null });
  });

  it("is refused module-switched-off while chat is off, sending nothing", async () => {
    const family = await checkInFamily();
    await expectStatus(call(family, family.dad, switchChat(false)), 200);

    expectProblem(
      await call(family, family.olaApp, checkIn([family.mum], { postToChat: true })),
      409,
      problemTypes.moduleSwitchedOff,
    );

    await expectStatus(call(family, family.dad, switchChat(true)), 200);
    await expectNothingSent(family);
  });

  it("is refused module-permission-too-low without edit on chat, sending nothing", async () => {
    const family = await checkInFamily();
    await expectStatus(
      call(family, family.dad, setPermission(family.ola, CHAT_MODULE_KEY, "view")),
      200,
    );

    expectProblem(
      await call(family, family.olaApp, checkIn([family.mum], { postToChat: true })),
      403,
      problemTypes.modulePermissionTooLow,
    );

    await expectNothingSent(family);
  });
});

describe("a check-in's notification and chat post", () => {
  it("leave no notification when the post fails", async () => {
    const family = await checkInFamily({
      ports: (platform): Partial<ModulePlatform> => ({
        familyPosts: {
          refusal: (member) => platform.familyPosts.refusal(member),
          post: (post) => {
            platform.familyPosts.post(post);
            throw new Error("The post failed");
          },
        },
      }),
    });

    await expectStatus(
      call(family, family.olaApp, checkIn([family.mum], { postToChat: true })),
      500,
    );

    await expectNothingSent(family);
  });

  it("leave no chat post when the notification fails", async () => {
    const family = await checkInFamily({
      ports: (platform): Partial<ModulePlatform> => ({
        notifications: {
          ...platform.notifications,
          notify: (request) => {
            if (request.type === "location.check-in") throw new Error("The notification failed");
            return platform.notifications.notify(request);
          },
        },
      }),
    });

    await expectStatus(
      call(family, family.olaApp, checkIn([family.mum], { postToChat: true })),
      500,
    );

    await expectNothingSent(family);
  });
});
