import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  auditEntrySchema,
  auditEventAreas,
  auditEventSchemas,
  auditEventTypes,
  isInAuditArea,
  type AuditEventType,
} from "./audit-log.ts";

const webhookSetup = {
  name: "Lights",
  addressOrigin: "https://example.com",
  inHomeNetwork: false,
  events: ["task-done"],
  on: true,
};

const sampleDetails: Record<AuditEventType, Record<string, unknown>> = {
  "sign-in.succeeded": { sessionId: "session-1", sharedDevice: true },
  "sign-in.failed": {},
  "sign-in.second-factor-failed": { method: "totp", challengeVoided: false },
  "sign-in.confirmed": {},
  "sign-in.rate-limited": { limit: "address", retryAfterSeconds: 12 },
  "sign-in.account-locked": { lockedUntil: "2026-03-01T09:15:00.000Z" },
  "sign-out": {},
  "session.ended": { reason: "ended-all", count: 3 },
  "app-sign-in.code-issued": { redirectUri: "https://app.example.test/sign-in" },
  "app-sign-in.code-reused": { sessionId: "8f6f0b1c-3c1e-4c2a-9a55-0b8a54f1f6a1" },
  "setup-link.issued": {
    purpose: "member",
    reason: "reset",
    expiresAt: "2026-03-02T09:00:00.000Z",
  },
  "setup-link.used": { purpose: "first-admin" },
  "invitation.created": {
    invitationId: "invitation-1",
    role: "parent",
    expiresAt: "2026-03-08T09:00:00.000Z",
  },
  "invitation.revoked": { invitationId: "invitation-1" },
  "invitation.emailed": { invitationId: "invitation-1", reason: "rejected" },
  "invitation.accepted": { invitationId: "invitation-1", role: "child" },
  "member.added": { role: "child" },
  "member.admin-marked": {},
  "member.admin-unmarked": { recoveryCodesDeleted: true },
  "member.disabled": { sessionsEnded: 2 },
  "member.enabled": {},
  "member.removed": { by: "manager", sessionsEnded: 1, filesRemoved: 2 },
  "member.sessions-ended": { count: 1 },
  "member.profile-changed": {
    fields: ["username", "colour"],
    username: { before: "ola", after: "ola.k" },
  },
  "member.email-changed": { change: "added", via: "confirmation-link" },
  "member.email-confirmation-requested": { sent: true },
  "member.avatar-changed": { change: "set" },
  "member.permissions-changed": {
    changes: [{ module: "shopping-list", before: "edit", after: "none" }],
  },
  "password.one-time-set": { sessionsEnded: 0 },
  "password.changed": { reason: "changed", sessionsEnded: 2 },
  "password.removed": {},
  "second-factor.added": { secondFactorId: "factor-1", kind: "totp" },
  "second-factor.removed": { secondFactorId: "factor-1", kind: "totp" },
  "passkey.renamed": { secondFactorId: "factor-2" },
  "sso-provider.added": { providerId: "provider-1", kind: "google", name: "Google" },
  "sso-provider.changed": {
    providerId: "provider-1",
    kind: "oidc",
    name: "Family IdP",
    fields: ["clientSecret", "enabled"],
  },
  "sso-provider.removed": { providerId: "provider-1", kind: "github", name: "GitHub" },
  "sso-link.added": { linkId: "link-1", providerId: "provider-1" },
  "sso-link.removed": { linkId: "link-1", providerId: "provider-1", byManager: true },
  "recovery-codes.generated": { reason: "first-second-factor" },
  "recovery-code.used": { remaining: 9 },
  "module.switched": { module: "shopping-list", on: true },
  "settings.changed": {
    setting: "audit-retention",
    before: { days: 365 },
    after: { days: 90 },
  },
  "admin.reset": { reset: ["password"], sessionsEnded: 2 },
  "update.requested": { fromVersion: "1.2.0", toVersion: "1.3.0" },
  "update.finished": {
    fromVersion: "1.2.0",
    toVersion: "1.3.0",
    result: "rolled-back",
    reason: "unhealthy",
  },
  "update.branch-switched": { fromBranch: "feature/maps", toBranch: "main" },
  "location.history-deleted": {},
  "chat.history-cleared": {
    clearing: "old-files",
    conversationCount: 0,
    messageCount: 2,
    fileCount: 5,
    bytes: 12000,
  },
  "connection.made": {
    connectionId: "c1",
    kind: "integration-session",
    name: "Home Assistant",
    reach: {
      name: "Home Assistant",
      modules: [{ module: "tasks", permission: "view" }],
      sendNotifications: false,
      createTasks: false,
      knowWhoIsHome: false,
    },
  },
  "connection.changed": {
    connectionId: "c1",
    kind: "integration-session",
    name: "Home Assistant",
    before: {
      name: "Home Assistant",
      modules: [{ module: "tasks", permission: "view" }],
      sendNotifications: false,
      createTasks: false,
      knowWhoIsHome: false,
    },
    after: {
      name: "Home Assistant",
      modules: [{ module: "tasks", permission: "view" }],
      sendNotifications: false,
      createTasks: false,
      knowWhoIsHome: false,
    },
  },
  "connection.token-replaced": {
    connectionId: "c1",
    kind: "integration-session",
    name: "Home Assistant",
  },
  "connection.ended": {
    connectionId: "c1",
    kind: "integration-session",
    name: "Home Assistant",
  },
  "webhook.made": { webhookId: "w1", name: "Lights", setup: webhookSetup },
  "webhook.changed": {
    webhookId: "w1",
    name: "Lights",
    before: webhookSetup,
    after: { ...webhookSetup, on: false },
    addressChanged: false,
  },
  "webhook.secret-replaced": { webhookId: "w1", name: "Lights" },
  "webhook.ended": { webhookId: "w1", name: "Lights" },
};

function entryOf(type: string, details: unknown): unknown {
  return {
    id: "entry-1",
    at: "2026-03-01T09:00:00.000Z",
    actor: { kind: "member", memberId: "member-1" },
    targetMemberId: null,
    outcome: "succeeded",
    ip: "203.0.113.7",
    userAgent: "test",
    type,
    details,
  };
}

/** Every property name in a JSON schema, however deep. */
function keysOf(node: unknown): string[] {
  if (typeof node !== "object" || node === null) return [];
  const keys: string[] = [];
  for (const [name, value] of Object.entries(node)) {
    if (name === "properties" && typeof value === "object" && value !== null) {
      for (const [property, child] of Object.entries(value)) keys.push(property, ...keysOf(child));
    } else {
      keys.push(...keysOf(value));
    }
  }
  return keys;
}

describe("auditEventSchemas", () => {
  it("has a details schema for every event type", () => {
    expect(Object.keys(auditEventSchemas).toSorted()).toEqual([...auditEventTypes].toSorted());
  });

  it("parses a sample of each type", () => {
    for (const type of auditEventTypes) {
      expect(auditEventSchemas[type].safeParse(sampleDetails[type]).success, type).toBe(true);
    }
  });

  it.each(["password", "token", "url", "username"])("refuses an extra %s field", (field) => {
    for (const type of auditEventTypes) {
      const details = sampleDetails[type];
      const result = auditEventSchemas[type].safeParse({ ...details, [field]: "x" });
      expect(result.success, `${type} with ${field}`).toBe(false);
    }
  });

  it("refuses an extra field inside settings.changed's before and after", () => {
    const result = auditEventSchemas["settings.changed"].safeParse({
      setting: "audit-retention",
      before: { days: 365, token: "x" },
      after: { days: 90 },
    });
    expect(result.success).toBe(false);
  });

  it("discriminates settings.changed on its setting", () => {
    const schema = auditEventSchemas["settings.changed"];
    expect(
      schema.safeParse({
        setting: "files",
        before: { sizeLimitBytes: 1, freeSpaceReserveBytes: 2 },
        after: { sizeLimitBytes: 3, freeSpaceReserveBytes: 4 },
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        setting: "sign-in-limits",
        before: { failuresPerMinute: 30, failuresPerHour: 100 },
        after: { failuresPerMinute: 10, failuresPerHour: 50 },
      }).success,
    ).toBe(true);
    // The values of another setting don't fit.
    expect(
      schema.safeParse({
        setting: "files",
        before: { days: 365 },
        after: { days: 90 },
      }).success,
    ).toBe(false);
    expect(schema.safeParse({ setting: "unknown", before: {}, after: {} }).success).toBe(false);
  });

  it("has no field for a secret, a link, an email or a typed username", () => {
    // The walk really finds the keys, including those nested in a union.
    expect(keysOf(z.toJSONSchema(auditEventSchemas["sign-in.rate-limited"]))).toEqual([
      "limit",
      "retryAfterSeconds",
    ]);
    expect(keysOf(z.toJSONSchema(auditEventSchemas["settings.changed"]))).toContain("days");
    // A renamed member's usernames are ones a member really had, never one someone typed; a linked
    // SSO sign-in's id names the row, never a set-up link. The email settings' username is the mail
    // server's account an admin saved, and their password fields only say whether one is set.
    const allowed = new Set([
      "member.profile-changed.username",
      "settings.changed.username",
      "settings.changed.passwordSet",
      "settings.changed.passwordChanged",
      "sso-link.added.linkId",
      "sso-link.removed.linkId",
    ]);
    for (const type of auditEventTypes) {
      for (const key of keysOf(z.toJSONSchema(auditEventSchemas[type]))) {
        if (allowed.has(`${type}.${key}`)) continue;
        expect(key, `${type}.${key}`).not.toMatch(/password|token|secret|url|link|username|email/i);
      }
    }
  });
});

describe("auditEventAreas", () => {
  it("lists each event type's area once, in the event types' order", () => {
    const areasOfTypes = [...new Set(auditEventTypes.map((type) => type.split(".")[0]))];
    expect(auditEventAreas).toEqual(areasOfTypes);
  });
});

describe("isInAuditArea", () => {
  it("matches the part before the dot, or an event's own name", () => {
    expect(isInAuditArea("sign-in.failed", "sign-in")).toBe(true);
    expect(isInAuditArea("sign-out", "sign-out")).toBe(true);
    expect(isInAuditArea("settings.changed", "settings")).toBe(true);
  });

  it("doesn't match another area or a prefix of a name", () => {
    expect(isInAuditArea("sign-in.failed", "sign-out")).toBe(false);
    expect(isInAuditArea("sign-out", "sign-in")).toBe(false);
    expect(isInAuditArea("setup-link.used", "settings")).toBe(false);
  });
});

describe("auditEntrySchema", () => {
  it("parses a sample entry of each type", () => {
    for (const type of auditEventTypes) {
      const result = auditEntrySchema.safeParse(entryOf(type, sampleDetails[type]));
      expect(result.success, type).toBe(true);
    }
  });

  it("refuses an entry whose details don't fit its type, or an unknown type", () => {
    expect(auditEntrySchema.safeParse(entryOf("sign-out", { password: "x" })).success).toBe(false);
    expect(auditEntrySchema.safeParse(entryOf("sign-in.rate-limited", {})).success).toBe(false);
    expect(auditEntrySchema.safeParse(entryOf("sign-in.nope", {})).success).toBe(false);
  });
});
