import type { FamilyDocument } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  callAction,
  changeAssistantSettings,
  connectAssistant,
  requestAs,
} from "../../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { loadConfig } from "../../../../platform/config.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import { uploadThroughTus } from "../../../../test-support/uploads.ts";

const BASE = "/api/v1/documents";

let family: Family;
let parent: SignedInTestMember;
let otherParent: SignedInTestMember;
let close: () => Promise<void>;

beforeEach(async () => {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  family = await makeFamily({
    database,
    files: storage.files,
    config: { ...loadConfig({}), dataDir: storage.dataDir },
  });
  close = async () => {
    await family.close();
    await storage.close();
    database.sqlite.close();
  };
  parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  otherParent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, parent, { modules: ["documents"] });
});
afterEach(async () => {
  await close();
});

/** The other Parent's document, private as every new one is. */
async function addDocument(): Promise<FamilyDocument> {
  const fileId = await uploadThroughTus(family.app, otherParent.cookie, {
    name: "policy-scan.pdf",
    mediaType: "application/pdf",
    content: Buffer.from("%PDF-1.7 policy"),
  });
  const added = await requestAs(family, otherParent, "POST", BASE, {
    title: "Home insurance",
    category: "insurance",
    note: "Call before the summer",
    expiresOn: "2030-05-12",
    fileIds: [fileId],
  });
  expect(added.statusCode, added.body).toBe(201);
  return added.json<FamilyDocument>();
}

it("reads a shared document's details, with nothing of its files but how many there are", async () => {
  const document = await addDocument();
  const { id } = document;
  const shared = await requestAs(family, otherParent, "PUT", `${BASE}/${id}/sharing`, {
    sharing: "chosen",
    chosenMemberIds: [parent.member.id],
  });
  expect(shared.statusCode, shared.body).toBe(200);
  const assistant = await connectAssistant(family, parent, { modules: ["documents"] });

  const found = await callAction(family, assistant, "find", { words: "insurance" });
  const answer = await callAction(family, assistant, "read", { kind: "document", id });
  const writer = { writtenBy: "member", writerName: otherParent.member.displayName };
  expect(found["items"]).toEqual([expect.objectContaining({ kind: "document", id, ...writer })]);
  expect(answer).toEqual({
    id,
    title: "Home insurance",
    category: "insurance",
    owner: otherParent.member.id,
    expiresOn: "2030-05-12",
    sharing: "chosen",
    sharedWith: [parent.member.id],
    reminders: document.reminders,
    fileCount: 1,
    timesRenewed: 0,
    addedAt: document.createdAt,
    changedAt: document.updatedAt,
    changedBy: otherParent.member.id,
    link: `${family.origin}/documents/${id}`,
    text: "Call before the summer",
    ...writer,
  });
  const [file] = document.files;
  if (file === undefined) throw new Error("The document has no file");
  for (const secret of [file.id, file.name, file.downloadUrl]) {
    expect(JSON.stringify([found, answer])).not.toContain(secret);
  }
});

it("can't find or read another member's private document, which its owner's assistant can", async () => {
  const { id } = await addDocument();
  const theirs = await connectAssistant(family, parent, { modules: ["documents"] });
  expect(await callAction(family, theirs, "find", { words: "insurance" })).toEqual({ items: [] });
  const refused = await callAction(family, theirs, "read", { kind: "document", id });
  expect(refused.refused).toContain("no such");

  const own = await connectAssistant(family, otherParent, { modules: ["documents"] });
  const answer = await callAction(family, own, "read", { kind: "document", id });
  expect(answer).toMatchObject({ title: "Home insurance", sharing: "private" });
  expect(answer).not.toHaveProperty("writtenBy");
});
