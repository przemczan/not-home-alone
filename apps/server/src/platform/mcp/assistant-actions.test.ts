import type { AssistantModule, ChatConversation, ChatMessage } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  callAction,
  callMcp,
  changeAssistantSettings,
  connectAssistant,
  listActions,
  requestAs,
  type ConnectedAssistant,
} from "../../../test/support/assistants.ts";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const ALL_MODULES: readonly AssistantModule[] = [
  "calendar",
  "tasks",
  "shopping-list",
  "notes",
  "chat",
  "documents",
  "location",
];

let family: Family;
let admin: SignedInTestMember;
let member: SignedInTestMember;

beforeEach(async () => {
  family = await makeFamily();
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  member = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, admin, { modules: [...ALL_MODULES] });
});
afterEach(async () => {
  await family.close();
});

async function namesOffered(assistant: ConnectedAssistant): Promise<readonly string[]> {
  return (await listActions(family, assistant)).map(({ name }) => name).toSorted();
}

async function make(url: string, payload: Readonly<Record<string, unknown>>): Promise<string> {
  const made = await requestAs(family, admin, "POST", url, payload);
  expect(made.statusCode, made.body).toBe(201);
  return made.json<{ id: string }>().id;
}

it("offers the fourteen actions with their labels, and none that deletes", async () => {
  const assistant = await connectAssistant(family, member, { modules: ALL_MODULES });
  const labelled = (await listActions(family, assistant)).map(({ name, annotations }) => [
    name,
    annotations["readOnlyHint"] === true ? "reads" : annotations["destructiveHint"],
  ]);
  expect(Object.fromEntries(labelled)).toEqual({
    find: "reads",
    read: "reads",
    list_members: "reads",
    list_events: "reads",
    list_tasks: "reads",
    list_shopping: "reads",
    add_event: false,
    add_task: false,
    add_shopping_items: false,
    add_note: false,
    add_to_note: false,
    mark_task_done: false,
    change_event: true,
    change_task: true,
  });
});

it("reaches nothing in a module that isn't ticked", async () => {
  const taskId = await make("/api/v1/tasks", { title: "Plumber" });
  const noteId = await make("/api/v1/notes/notes", { title: "Plumber", text: "" });
  const shared = await requestAs(family, admin, "PUT", `/api/v1/notes/notes/${noteId}/shared`);
  expect(shared.statusCode, shared.body).toBeLessThan(300);
  const assistant = await connectAssistant(family, member, { modules: ["tasks"] });

  expect(await namesOffered(assistant)).toEqual([
    "add_task",
    "change_task",
    "find",
    "list_members",
    "list_tasks",
    "mark_task_done",
    "read",
  ]);
  const found = await callAction(family, assistant, "find", { words: "plumber" });
  expect(found["items"]).toEqual([expect.objectContaining({ kind: "task", id: taskId })]);
  for (const [name, input] of [
    ["find", { words: "plumber", module: "notes" }],
    ["read", { kind: "note", id: noteId }],
  ] as const) {
    expect((await callAction(family, assistant, name, input)).refused, name).toBeDefined();
  }
  await expect(callAction(family, assistant, "add_note", { title: "Mine" })).rejects.toThrow(
    "tools/call failed",
  );
});

it("loses a module at once when it is hidden from the member or switched off", async () => {
  const taskId = await make("/api/v1/tasks", { title: "Plumber" });
  const assistant = await connectAssistant(family, member, { modules: ["tasks", "calendar"] });
  const permissions = `/api/v1/members/${member.member.id}/permissions`;
  const expectNoTasks = async (): Promise<void> => {
    const offered = await namesOffered(assistant);
    expect(offered).toContain("list_events");
    expect(offered.filter((name) => name.includes("task"))).toEqual([]);
    expect(await callAction(family, assistant, "find", { words: "plumber" })).toEqual({
      items: [],
    });
    const read = await callAction(family, assistant, "read", { kind: "task", id: taskId });
    expect(read.refused).toBeDefined();
  };

  await requestAs(family, admin, "PUT", permissions, { permissions: { tasks: "view" } });
  expect((await namesOffered(assistant)).filter((name) => name.includes("task"))).toEqual([
    "list_tasks",
    "mark_task_done",
  ]);
  await requestAs(family, admin, "PUT", permissions, { permissions: { tasks: "none" } });
  await expectNoTasks();
  await requestAs(family, admin, "PUT", permissions, { permissions: { tasks: "edit" } });
  await requestAs(family, admin, "PUT", "/api/v1/modules/tasks/switch", { on: false });
  await expectNoTasks();
});

it("never reaches the check-ins Location posts to General", async () => {
  const school = { latitude: 52.2297, longitude: 21.0122 };
  await make("/api/v1/location/places", { name: "School", ...school, radiusM: 150 });
  const listed = await requestAs(family, admin, "GET", "/api/v1/chat/conversations");
  const general = listed
    .json<{ conversations: ChatConversation[] }>()
    .conversations.find(({ kind }) => kind === "general");
  const messages = `/api/v1/chat/conversations/${general?.id ?? ""}/messages`;
  // Only the mobile app checks in.
  const adminApp = await family.signInApp(admin);
  const checkIn = async (latitude: number): Promise<void> => {
    family.clock.advance({ ms: 1 });
    const sent = await family.app.inject({
      method: "POST",
      url: "/api/v1/location/check-ins",
      headers: { ...apiHeaders, authorization: `Bearer ${adminApp}` },
      payload: {
        text: "arrived",
        recipientIds: [member.member.id],
        position: {
          latitude,
          longitude: school.longitude,
          accuracyM: 12,
          recordedAt: family.clock.now().toISOString(),
        },
        postToChat: true,
      },
    });
    expect(sent.statusCode, sent.body).toBeLessThan(300);
  };

  await checkIn(school.latitude);
  // Away from every family place, so its message has no link to tell it by.
  await checkIn(school.latitude + 1);
  family.clock.advance({ ms: 1 });
  const ownId = await make(messages, { text: "Soup for dinner" });

  const inApp = (await requestAs(family, member, "GET", messages)).json<{
    messages: ChatMessage[];
  }>().messages;
  const checkIns = inApp.filter(({ id }) => id !== ownId);
  expect(checkIns.map(({ link }) => link === null)).toEqual([true, false]);

  // Location is ticked too: it gives places by name, and nobody's whereabouts.
  const assistant = await connectAssistant(family, member, { modules: ["chat", "location"] });
  for (const { id, text } of checkIns) {
    const words = text.split(" ")[0] ?? "";
    const search = `/api/v1/chat/messages/search?query=${encodeURIComponent(words)}`;
    const foundInApp = (await requestAs(family, member, "GET", search)).body;
    expect(foundInApp).toContain(id);
    const found = await callAction(family, assistant, "find", { words, module: "chat" });
    expect(found["items"]).toEqual([]);
    expect(
      (await callAction(family, assistant, "read", { kind: "message", id })).refused,
    ).toContain("no such");
  }
  const own = await callAction(family, assistant, "read", { kind: "message", id: ownId });
  expect(own["items"]).toEqual([expect.objectContaining({ id: ownId, text: "Soup for dinner" })]);
});

it("goes on where a cut answer says", async () => {
  for (let count = 0; count < 51; count += 1) {
    await make("/api/v1/tasks", { title: `Task ${String(count)}` });
  }
  const assistant = await connectAssistant(family, member);
  const first = await callAction(family, assistant, "list_tasks");
  expect(first["items"]).toHaveLength(50);
  const rest = await callAction(family, assistant, "list_tasks", {
    startAt: first["nextStartAt"],
  });
  expect(rest["items"]).toHaveLength(1);
  expect(rest["nextStartAt"]).toBeUndefined();
});

it("answers the protocol version without a start as well", async () => {
  const assistant = await connectAssistant(family, member);
  const response = await callMcp(family, assistant.accessToken, {
    headers: {
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": "tools/call",
      "mcp-name": "list_members",
    },
    payload: {
      method: "tools/call",
      params: {
        name: "list_members",
        arguments: {},
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "Claude", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers["content-type"]).toContain("application/json");
  const you = expect.objectContaining({ id: member.member.id, you: true });
  expect(response.json()).toMatchObject({
    result: { structuredContent: { items: expect.arrayContaining([you]) } },
  });
});
