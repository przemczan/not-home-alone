import { problemTypes, type Assistant } from "@nothomealone/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assistantCode,
  callMcp,
  changeAssistantSettings,
  connectAssistant,
  refreshAssistant,
  registerAssistantApp,
  requestAs,
  swapAssistantCode,
} from "../../../../../test/support/assistants.ts";
import { auditEntries, lastAuditEntry } from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";

const SETTINGS = "/api/v1/integrations/assistant-settings";
const OWN = "/api/v1/account/assistants";
const CONNECTIONS = "/api/v1/integrations/connections";

let family: Family;
let admin: SignedInTestMember;
let parent: SignedInTestMember;

beforeEach(async () => {
  family = await makeFamily();
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  parent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, admin);
});
afterEach(async () => {
  await family.close();
});

interface OwnAssistants {
  readonly assistants: readonly Assistant[];
  readonly allowed: boolean;
  readonly offeredModules: readonly string[];
  readonly address: string;
}

async function ownAssistants(member: SignedInTestMember): Promise<OwnAssistants> {
  return (await requestAs(family, member, "GET", OWN)).json<OwnAssistants>();
}

describe("the settings", () => {
  it("are an admin's with a recent sign-in, and each change is in the audit log", async () => {
    expect(lastAuditEntry(family, "settings.changed")).toMatchObject({
      actor: { memberId: admin.member.id },
      details: { setting: "assistants", before: { allowed: false }, after: { allowed: true } },
    });
    const body = { allowed: false, modules: [] };
    for (const method of ["GET", "PUT"] as const) {
      const payload = method === "PUT" ? body : undefined;
      const refused = await requestAs(family, parent, method, SETTINGS, payload);
      expect(refused.json()).toMatchObject({ type: problemTypes.forbidden });
    }
    family.clock.advance({ minutes: 11 });
    expect((await requestAs(family, admin, "PUT", SETTINGS, body)).json()).toMatchObject({
      type: problemTypes.recentSignInRequired,
    });
  });
});

describe("a member's assistants", () => {
  it("are listed for them alone, with what it takes to connect another", async () => {
    const { connectionId, accessToken } = await connectAssistant(family, parent, {
      modules: ["calendar"],
      outsideCalendars: true,
    });
    await callMcp(family, accessToken);
    const now = family.clock.now().toISOString();
    expect(await ownAssistants(parent)).toEqual({
      assistants: [
        {
          id: connectionId,
          name: "Claude",
          createdAt: now,
          lastUsedAt: now,
          modules: ["calendar"],
          outsideCalendars: true,
        },
      ],
      allowed: true,
      offeredModules: ["calendar", "tasks", "shopping-list", "notes"],
      address: `${family.origin}/mcp`,
    });
    expect((await ownAssistants(admin)).assistants).toEqual([]);
  });

  it("change modules at once, to those on offer or ticked already, by their member only", async () => {
    const { connectionId } = await connectAssistant(family, parent, { modules: ["tasks"] });
    await changeAssistantSettings(family, admin, { modules: ["notes"] });
    const change = (modules: string[], member = parent) =>
      requestAs(family, member, "PATCH", `${OWN}/${connectionId}`, {
        modules,
        outsideCalendars: true,
      });

    expect((await change(["notes"], admin)).statusCode).toBe(404);
    expect((await change(["calendar"])).json()).toMatchObject({
      type: problemTypes.assistantModuleNotOffered,
    });
    expect((await change(["tasks", "notes"])).json()).toMatchObject({
      modules: ["tasks", "notes"],
      outsideCalendars: false,
    });
    expect(auditEntries(family, "connection.changed")).toHaveLength(1);
  });
});

/** Each way a parent's assistant ends, by the parent, an admin, or what happens to the parent. */
const endings: Record<string, (connectionId: string) => Promise<{ statusCode: number }>> = {
  "its member ends it": (id) => requestAs(family, parent, "DELETE", `${OWN}/${id}`),
  "an admin ends it": (id) => requestAs(family, admin, "DELETE", `${CONNECTIONS}/${id}`),
  "assistants are no longer allowed": () =>
    requestAs(family, admin, "PUT", SETTINGS, { allowed: false, modules: ["tasks"] }),
  "its member is disabled": () =>
    requestAs(family, admin, "PUT", `/api/v1/members/${parent.member.id}/disabled`, {
      disabled: true,
    }),
  "its member is removed": () =>
    requestAs(family, admin, "DELETE", `/api/v1/members/${parent.member.id}`),
  "its member leaves": () => requestAs(family, parent, "DELETE", "/api/v1/account"),
  "its member gets a one-time password": () =>
    requestAs(family, admin, "POST", `/api/v1/members/${parent.member.id}/one-time-password`, {
      password: "another horse battery staple",
    }),
  "all its member's sessions are ended": () =>
    requestAs(family, admin, "DELETE", `/api/v1/members/${parent.member.id}/sessions`),
};

describe("an assistant stops at once, with a code not used yet, when", () => {
  it.each(Object.keys(endings))("%s", async (how) => {
    const assistant = await connectAssistant(family, parent);
    const others = await connectAssistant(family, admin);
    const clientId = await registerAssistantApp(family);
    const code = await assistantCode(family, parent, clientId);
    expect((await callMcp(family, assistant.accessToken)).statusCode).toBe(200);

    const ended = await endings[how]?.(assistant.connectionId);
    expect(ended?.statusCode).toBeLessThan(300);

    expect((await callMcp(family, assistant.accessToken)).statusCode).toBe(401);
    expect((await refreshAssistant(family, assistant)).json()).toEqual({ error: "invalid_grant" });
    expect(auditEntries(family, "connection.ended")).toContainEqual(
      expect.objectContaining({
        details: expect.objectContaining({ connectionId: assistant.connectionId }),
      }),
    );

    const endsOnlyThisOne = how === "its member ends it" || how === "an admin ends it";
    const swapped = await swapAssistantCode(family, clientId, code);
    expect(swapped.statusCode).toBe(endsOnlyThisOne ? 200 : 400);
    const endsEveryone = how === "assistants are no longer allowed";
    const { statusCode } = await callMcp(family, others.accessToken);
    expect(statusCode).toBe(endsEveryone ? 401 : 200);
  });
});
