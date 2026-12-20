import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { FakePushSender } from "../../../test-support/fake-push-sender.ts";
import { migratedDatabase, silentLogger } from "../../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../../family.ts";
import { SessionEndedHook } from "../../http/caller.ts";
import type { PushSubscriptionKind } from "./push-endpoint.ts";
import { createWebPushPlatform } from "./web-push-platform.ts";

function setup(kind: PushSubscriptionKind = "browser") {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const sessionEnded = new SessionEndedHook();
  const liveSessions = new Set<string>();
  const platform = createWebPushPlatform({
    db: database.db,
    familyId,
    clock: new FakeClock(),
    secretKey: randomBytes(32),
    origin: "https://home.example",
    defaultLanguage: "en",
    sessionEnded,
    activeSessionIds: { list: () => [...liveSessions] },
    recipients: { find: () => [] },
    sender: new FakePushSender(),
    logger: silentLogger,
  });
  const subscribe = (memberId: string, sessionId: string): void => {
    liveSessions.add(sessionId);
    platform.subscriptions.upsertForSession(memberId, sessionId, kind, {
      endpoint: `https://fcm.googleapis.com/fcm/send/${sessionId}`,
      p256dh: createECDH("prime256v1").generateKeys(),
      auth: randomBytes(16),
    });
  };
  const sessionsSubscribed = (): string[] =>
    platform.subscriptions
      .forMembers(["member-1", "member-2"])
      .map((each) => each.sessionId)
      .toSorted();
  return {
    database,
    familyId,
    liveSessions,
    platform,
    sessionEnded,
    sessionsSubscribed,
    subscribe,
  };
}

describe.each<PushSubscriptionKind>(["browser", "mobile-app"])(
  "createWebPushPlatform, for a %s subscription",
  (kind) => {
    it("removes a session's subscription when the session ends", () => {
      const { sessionEnded, sessionsSubscribed, subscribe } = setup(kind);
      subscribe("member-1", "phone");
      subscribe("member-1", "laptop");

      sessionEnded.sessionEnded("phone");

      expect(sessionsSubscribed()).toEqual(["laptop"]);
    });

    it("sweeps the subscriptions whose session is gone in its hourly chore", async () => {
      const { liveSessions, platform, sessionsSubscribed, subscribe } = setup(kind);
      subscribe("member-1", "phone");
      subscribe("member-2", "tablet");
      liveSessions.delete("tablet");

      await platform.orphansChore.run();

      expect(sessionsSubscribed()).toEqual(["phone"]);
    });

    it("deletes a removed member's subscriptions in the removal's transaction", () => {
      const { database, familyId, platform, sessionsSubscribed, subscribe } = setup(kind);
      subscribe("member-1", "phone");
      subscribe("member-2", "tablet");

      database.db.transaction((tx) => {
        platform.deleteMemberData(tx, familyId, "member-1");
      });

      expect(sessionsSubscribed()).toEqual(["tablet"]);
    });
  },
);

describe("createWebPushPlatform", () => {
  it("is the web-push channel, idle with nothing queued", async () => {
    const { platform } = setup();
    expect(platform.channel.key).toBe("web-push");
    await expect(platform.idle()).resolves.toBeUndefined();
  });
});
