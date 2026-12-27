import type { Task } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  callAction,
  changeAssistantSettings,
  connectAssistant,
  requestAs,
  type ConnectedAssistant,
} from "../../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";

let family: Family;
let parent: SignedInTestMember;
let child: SignedInTestMember;
let otherParent: SignedInTestMember;
let assistant: ConnectedAssistant;

beforeEach(async () => {
  family = await makeFamily();
  parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  child = await family.makeSignedInMember({ role: "child" });
  otherParent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, parent);
  assistant = await connectAssistant(family, parent);
});
afterEach(async () => {
  await family.close();
});

async function makeTask(
  member: SignedInTestMember,
  task: Readonly<Record<string, unknown>>,
): Promise<Task> {
  const made = await requestAs(family, member, "POST", "/api/v1/tasks", task);
  expect(made.statusCode, made.body).toBe(201);
  return made.json<Task>();
}

async function taskNow(taskId: unknown): Promise<Task> {
  return (await requestAs(family, parent, "GET", `/api/v1/tasks/${String(taskId)}`)).json<Task>();
}

async function doneTasks(filter: Readonly<Record<string, unknown>>): Promise<unknown> {
  return (await callAction(family, assistant, "list_tasks", { status: "done", ...filter }))[
    "items"
  ];
}

it("adds a task recorded as made through the assistant, once when the call is sent again", async () => {
  const asked = { title: "Water the plants", givenTo: child.member.id, steps: ["Balcony"] };
  const added = await callAction(family, assistant, "add_task", asked);
  expect(await callAction(family, assistant, "add_task", asked)).toEqual(added);

  const task = await taskNow(added["id"]);
  expect(added).toEqual({ id: task.id, link: `${family.origin}/tasks/${task.id}` });
  expect(task).toMatchObject({
    ownerId: parent.member.id,
    assigneeId: child.member.id,
    private: false,
    checklist: [{ text: "Balcony" }],
    addedThrough: { name: "Claude" },
  });
  const listed = await callAction(family, assistant, "list_tasks", { givenTo: child.member.id });
  expect(listed["items"]).toHaveLength(1);

  family.clock.advance({ minutes: 3 });
  expect((await callAction(family, assistant, "add_task", asked))["id"]).not.toBe(task.id);
});

it("changes the fields given, adds steps, and answers the old values", async () => {
  const task = await makeTask(parent, {
    title: "Dentist",
    dueDate: "2026-12-30",
    checklist: [{ text: "Call" }],
  });
  const changed = await callAction(family, assistant, "change_task", {
    id: task.id,
    title: "Call the dentist",
    dueDate: null,
    addSteps: ["Pay"],
  });
  expect(changed["changed"]).toEqual({
    title: { was: "Dentist", now: "Call the dentist" },
    dueDate: { was: "2026-12-30", now: null },
  });
  expect(await taskNow(task.id)).toMatchObject({
    checklist: [{ id: task.checklist[0]?.id, text: "Call" }, { text: "Pay" }],
    changedThrough: { name: "Claude" },
  });
  const emptied = await callAction(family, assistant, "change_task", { id: task.id, title: " " });
  expect(emptied.refused).toBeDefined();

  await callAction(family, assistant, "mark_task_done", { id: task.id });
  const late = await callAction(family, assistant, "change_task", { id: task.id, title: "Late" });
  expect(late.refused).toContain("Only an open task");
});

it("marks done a task given to the member or to anyone, never another member's", async () => {
  const anyones = await makeTask(parent, { title: "Bins" });
  const childs = await makeTask(parent, { title: "Homework", assigneeId: child.member.id });
  expect(await callAction(family, assistant, "mark_task_done", { id: anyones.id })).toMatchObject({
    status: "done",
  });
  const refused = await callAction(family, assistant, "mark_task_done", { id: childs.id });
  expect(refused.refused).toContain("another member");
  expect((await taskNow(childs.id)).status).toBe("open");

  const done = await callAction(family, assistant, "list_tasks", { status: "done" });
  expect(done["items"]).toEqual([expect.objectContaining({ id: anyones.id })]);
});

it("can't find, list, read, change or mark done another member's private task", async () => {
  const theirs = await makeTask(parent, { title: "Surprise party", private: true });
  const own = await connectAssistant(family, otherParent);
  const id = theirs.id;
  expect(await callAction(family, own, "find", { words: "surprise" })).toEqual({ items: [] });
  expect(await callAction(family, own, "list_tasks")).toEqual({ items: [] });
  for (const [name, input] of [
    ["read", { kind: "task", id }],
    ["change_task", { id, title: "Seen" }],
    ["mark_task_done", { id }],
  ] as const) {
    expect((await callAction(family, own, name, input)).refused, name).toContain("no such");
  }
  expect(await taskNow(id)).toMatchObject({ title: "Surprise party", status: "open" });
  // The member's own assistant does see it.
  const found = await callAction(family, assistant, "find", { words: "surprise" });
  expect(found["items"]).toEqual([expect.objectContaining({ kind: "task", id })]);
});

it("reads a task in full, naming another member who wrote it", async () => {
  const task = await makeTask(parent, {
    title: "Shed",
    description: "Paint it",
    checklist: [{ text: "Sand" }],
  });
  const own = await connectAssistant(family, otherParent);
  expect(await callAction(family, own, "read", { kind: "task", id: task.id })).toMatchObject({
    title: "Shed",
    text: "Paint it",
    steps: [{ text: "Sand", ticked: false }],
    writtenBy: "member",
    writerName: parent.member.displayName,
  });
});

it("adds steps once when the change is sent again", async () => {
  const task = await makeTask(parent, { title: "Pack", checklist: [{ text: "Coats" }] });
  const asked = { id: task.id, addSteps: ["Socks", "Hats"] };
  expect(await callAction(family, assistant, "change_task", asked)).toMatchObject({
    addedSteps: 2,
  });
  expect(await callAction(family, assistant, "change_task", asked)).toMatchObject({
    addedSteps: 0,
  });
  expect((await taskNow(task.id)).checklist.map(({ text }) => text)).toEqual([
    "Coats",
    "Socks",
    "Hats",
  ]);
});

it("lists the done tasks asked for, and still names who wrote one it changed", async () => {
  const theirs = await makeTask(otherParent, { title: "Bins", dueDate: "2026-03-03" });
  const mine = await makeTask(parent, { title: "Post", assigneeId: parent.member.id });
  for (const { id } of [theirs, mine]) {
    await callAction(family, assistant, "mark_task_done", { id });
  }

  const bins = {
    id: theirs.id,
    writtenBy: "member",
    writerName: otherParent.member.displayName,
  };
  expect(await doneTasks({ givenTo: "anyone" })).toEqual([expect.objectContaining(bins)]);
  expect(await doneTasks({ dueFrom: "2026-03-03", dueTo: "2026-03-03" })).toEqual([
    expect.objectContaining(bins),
  ]);
  expect(await doneTasks({ dueFrom: "2026-03-04" })).toEqual([]);
  expect(await doneTasks({ givenTo: parent.member.id })).toEqual([
    expect.objectContaining({ id: mine.id }),
  ]);
});
