import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { problemTypes, pushPayloadSchema, webPushRoutes } from "@nothomealone/contracts";
import { pino } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import { topicOf } from "../../../../platform/notifications/web-push/push-topic.ts";
import {
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationFamily,
  type Call,
  type LocationFamily,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(closeLocationFamilies);

interface LocateFamily extends LocationFamily {
  readonly parent: SignedInTestMember;
  readonly otherParent: SignedInTestMember;
  /** A Child without control, who shares with both Parents. */
  readonly child: SignedInTestMember;
  /** The Child's app, signed in with a token. */
  readonly childApp: Sender;
  /** The app's log lines from "locate now" and its pushes, in order. */
  readonly logged: unknown[];
}

/** A log line's message, which pino writes as `msg`. */
function msgOf(entry: unknown): string | undefined {
  return typeof entry === "object" &&
    entry !== null &&
    "msg" in entry &&
    typeof entry.msg === "string"
    ? entry.msg
    : undefined;
}

async function locateFamily(): Promise<LocateFamily> {
  const logged: unknown[] = [];
  const logger = pino(
    { level: "info" },
    {
      write: (line: string) => {
        const entry: unknown = JSON.parse(line);
        if (/^(Locate now|App push)/u.test(msgOf(entry) ?? "")) logged.push(entry);
      },
    },
  );
  const family = await locationFamily({ logger });
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Dad" });
  const otherParent = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  const childApp = { bearer: await family.signInApp(child) };
  return { ...family, parent, otherParent, child, childApp, logged };
}

const locate = (memberId: string): Call => ({
  method: "POST",
  url: `/api/v1/location/members/${memberId}/locate`,
});

function endpointOf(device: string): string {
  return `https://fcm.googleapis.com/fcm/send/${device}`;
}

/** Turns push on for the sender's session: the app's token makes a mobile-app registration. */
async function subscribe(family: LocationFamily, sender: Sender, device: string): Promise<void> {
  await expectStatus(
    call(family, sender, {
      method: "PUT",
      url: webPushRoutes.putPushSubscription.path,
      payload: {
        endpoint: endpointOf(device),
        expirationTime: null,
        keys: {
          p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
          auth: randomBytes(16).toString("base64url"),
        },
      },
    }),
    204,
  );
}

describe("POST /api/v1/location/members/:memberId/locate", () => {
  it("pushes the member's app, not their browser, with high urgency for 2 minutes", async () => {
    const family = await locateFamily();
    const { parent, child, childApp } = family;
    await subscribe(family, childApp, "ola-phone");
    await subscribe(family, child, "ola-browser");

    await expectStatus(call(family, parent, locate(child.member.id)), 202);

    await family.pushSender.sentCount(1);
    expect(family.pushSender.sent).toEqual([
      {
        endpoint: endpointOf("ola-phone"),
        payload: {
          v: 1,
          id: expect.any(String),
          namespace: "location",
          title: "Dad pyta, gdzie jesteś",
          body: "",
          link: "/location",
          tag: "location:locate",
          action: "locate",
        },
        delivery: { ttlSeconds: 120, urgency: "high", topic: topicOf("location:locate") },
      },
    ]);
    expect(pushPayloadSchema.safeParse(family.pushSender.sent[0]?.payload).success).toBe(true);
    // The push service's answer is logged once the queue had it.
    await vi.waitFor(() => {
      expect(family.logged).toHaveLength(2);
    });
    expect(family.logged).toEqual([
      expect.objectContaining({
        level: 30,
        msg: "Locate now pushed",
        askerId: parent.member.id,
        memberId: child.member.id,
        phones: 1,
      }),
      expect.objectContaining({
        level: 30,
        msg: "App push sent",
        action: "locate",
        memberId: child.member.id,
      }),
    ]);
  });

  it("refuses a member who doesn't share with the caller, and the caller themselves", async () => {
    const family = await locateFamily();
    const { parent, child, childApp } = family;
    await subscribe(family, childApp, "ola-phone");
    await subscribe(family, { bearer: await family.signInApp(parent) }, "dad-phone");

    expectProblem(
      await call(family, child, locate(parent.member.id)),
      403,
      problemTypes.notSharedWithYou,
    );
    expectProblem(
      await call(family, parent, locate(parent.member.id)),
      403,
      problemTypes.notSharedWithYou,
    );
    expectProblem(await call(family, parent, locate(randomUUID())), 404, problemTypes.notFound);
    expect(family.pushSender.sent).toEqual([]);
    expect(family.logged.map(msgOf)).toEqual([
      "Locate now refused: not shared with the asker",
      "Locate now refused: not shared with the asker",
    ]);
  });

  it("answers no-phone-to-reach for a member with only a browser, without using up the minute", async () => {
    const family = await locateFamily();
    const { parent, child, childApp } = family;
    await subscribe(family, child, "ola-browser");

    expectProblem(
      await call(family, parent, locate(child.member.id)),
      409,
      problemTypes.noPhoneToReach,
    );
    expect(family.pushSender.sent).toEqual([]);
    expect(family.logged).toEqual([
      expect.objectContaining({
        msg: "Locate now refused: no phone to reach",
        askerId: parent.member.id,
        memberId: child.member.id,
      }),
    ]);

    await subscribe(family, childApp, "ola-phone");
    await expectStatus(call(family, parent, locate(child.member.id)), 202);
    await family.pushSender.sentCount(1);
    expect(family.pushSender.sent.map((push) => push.endpoint)).toEqual([endpointOf("ola-phone")]);
  });

  it("answers no-phone-to-reach for a member with no push at all", async () => {
    const family = await locateFamily();

    expectProblem(
      await call(family, family.parent, locate(family.child.member.id)),
      409,
      problemTypes.noPhoneToReach,
    );
  });

  it("allows one ask per asker and member a minute", async () => {
    const family = await locateFamily();
    const { parent, otherParent, child, childApp } = family;
    await subscribe(family, childApp, "ola-phone");

    await expectStatus(call(family, parent, locate(child.member.id)), 202);
    family.clock.advance({ ms: 30_000 });
    const tooSoon = await call(family, parent, locate(child.member.id));
    expectProblem(tooSoon, 429, problemTypes.rateLimited);
    expect(tooSoon.headers["retry-after"]).toBe("30");
    // Another asker has a minute of their own.
    await expectStatus(call(family, otherParent, locate(child.member.id)), 202);
    family.clock.advance({ ms: 30_000 });
    await expectStatus(call(family, parent, locate(child.member.id)), 202);

    await family.pushSender.sentCount(3);
    expect(family.pushSender.sent.map((push) => push.payload)).toEqual([
      expect.objectContaining({ title: "Dad pyta, gdzie jesteś" }),
      expect.objectContaining({ title: "Mum pyta, gdzie jesteś" }),
      expect.objectContaining({ title: "Dad pyta, gdzie jesteś" }),
    ]);
    expect(family.logged.map(msgOf)).toContain("Locate now refused: rate-limited");
  });
});
