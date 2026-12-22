import {
  CHAT_HISTORY_CLEARING_AGE_DAYS,
  messageDeletedEvent,
  messageEditedEvent,
  problemTypes,
  type ChatConversation,
  type ChatHistoryClearing,
  type ChatHistoryClearingSize,
  type ChatMessage,
} from "@nothomealone/contracts";
import { eq } from "drizzle-orm";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { auditLog } from "../../../../platform/database/schema.ts";
import type { LiveEventFields } from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { isFileOnDisk, uploadThroughTus } from "../../../../test-support/uploads.ts";
import { CLEARING_AGE_DAYS } from "../../domain/history-clearing.ts";
import { chatModule } from "../../index.ts";

interface ClearingFamily extends Family {
  /** Every event chat published, in order. */
  readonly published: LiveEventFields[];
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

/** A family whose chat records what it publishes. */
async function clearingFamily(): Promise<ClearingFamily> {
  const published: LiveEventFields[] = [];
  const recording: ModuleFactory = (platform) =>
    chatModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push(event);
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const family = await makeFamily({
    modules: instanceModules.map((module) => (module === chatModule ? recording : module)),
  });
  cleanups.push(async () => family.close());
  return { ...family, published };
}

const BASE = "/api/v1/chat";
const CLEARING = `${BASE}/history/clearing`;

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST",
  url: string,
  payload?: object,
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

function expectProblem(response: InjectResponse, status: number, type: string): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function conversationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<ChatConversation[]> {
  return (
    await answered<{ conversations: ChatConversation[] }>(
      call(family, member, "GET", `${BASE}/conversations`),
    )
  ).conversations;
}

async function generalOf(family: Family, member: SignedInTestMember): Promise<ChatConversation> {
  const general = (await conversationsOf(family, member)).find((each) => each.kind === "general");
  if (general === undefined) throw new Error("No General listed");
  return general;
}

async function posted(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  body: { readonly text?: string; readonly fileIds?: readonly string[] },
): Promise<ChatMessage> {
  return answered<ChatMessage>(
    call(family, member, "POST", `${BASE}/conversations/${conversationId}/messages`, body),
    201,
  );
}

async function messagesOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatMessage[]> {
  return (
    await answered<{ messages: ChatMessage[] }>(
      call(family, member, "GET", `${BASE}/conversations/${conversationId}/messages`),
    )
  ).messages;
}

/** Uploads a file of `bytes` bytes as the member, and answers its id. */
async function uploaded(
  family: Family,
  member: SignedInTestMember,
  bytes: number,
): Promise<string> {
  return uploadThroughTus(family.app, member.cookie, {
    name: "bill.pdf",
    mediaType: "application/pdf",
    content: Buffer.alloc(bytes, 7),
  });
}

async function measured(
  family: Family,
  admin: SignedInTestMember,
  clearing: ChatHistoryClearing,
): Promise<ChatHistoryClearingSize> {
  return answered(call(family, admin, "GET", `${CLEARING}?clearing=${clearing}`));
}

async function cleared(
  family: Family,
  admin: SignedInTestMember,
  clearing: ChatHistoryClearing,
): Promise<ChatHistoryClearingSize> {
  return answered(call(family, admin, "POST", CLEARING, { clearing }));
}

/**
 * Ann's old messages in General: text with a file, and a file alone; Ann's and Ben's old file alone
 * in their private room; then, past the age, a new message with a file from Cat, and the admin who
 * clears, signed in now, as the old sessions have ended.
 */
async function withHistory(family: ClearingFamily) {
  const ann = await family.makeSignedInMember({ role: "child" });
  const ben = await family.makeSignedInMember({ role: "child" });
  const general = await generalOf(family, ann);
  const room = await answered<ChatConversation>(
    call(family, ann, "POST", `${BASE}/private-rooms`, {
      name: "Secret",
      memberIds: [ben.member.id],
    }),
    201,
  );
  const oldFiles = [
    await uploaded(family, ann, 100),
    await uploaded(family, ann, 20),
    await uploaded(family, ann, 3),
  ] as const;
  const withText = await posted(family, ann, general.id, { text: "Bills", fileIds: [oldFiles[0]] });
  // A second apart, so a page shows them in the order posted.
  family.clock.advance({ ms: 1000 });
  const filesAlone = await posted(family, ann, general.id, { fileIds: [oldFiles[1]] });
  const inRoom = await posted(family, ann, room.id, { fileIds: [oldFiles[2]] });
  family.clock.advance({ days: CLEARING_AGE_DAYS + 1 });
  const cat = await family.makeSignedInMember({ role: "parent" });
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const newFile = await uploaded(family, cat, 5);
  const fresh = await posted(family, cat, general.id, { text: "New", fileIds: [newFile] });
  family.published.length = 0;
  return { general, room, oldFiles, withText, filesAlone, inRoom, newFile, fresh, admin };
}

async function expectOnDisk(family: Family, fileIds: readonly string[], onDisk: boolean) {
  await family.files.unlinkPending();
  for (const fileId of fileIds) {
    expect(await isFileOnDisk(family.dataDir, fileId), fileId).toBe(onDisk);
  }
}

function clearedAudit(family: Family): unknown[] {
  return family.database.db
    .select({ actorMemberId: auditLog.actorMemberId, details: auditLog.details })
    .from(auditLog)
    .where(eq(auditLog.type, "chat.history-cleared"))
    .all()
    .map((entry) => ({ ...entry, details: JSON.parse(entry.details) as unknown }));
}

describe("clearing chat history", () => {
  it("is an admin's alone, and clearing asks a recent sign-in", async () => {
    const family = await clearingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });

    expectProblem(
      await call(family, parent, "GET", `${CLEARING}?clearing=everything`),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, "POST", CLEARING, { clearing: "everything" }),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, admin, "POST", CLEARING, { clearing: "everything" }),
      403,
      problemTypes.recentSignInRequired,
    );
    expect(CLEARING_AGE_DAYS).toBe(CHAT_HISTORY_CLEARING_AGE_DAYS);
  });

  it("takes old files, deleting a message left with nothing, and keeps the new", async () => {
    const family = await clearingFamily();
    const history = await withHistory(family);
    const { admin, general, room } = history;
    const size = { conversationCount: 0, messageCount: 2, fileCount: 3, bytes: 123 };

    expect(await measured(family, admin, "old-files")).toEqual(size);
    expect(await cleared(family, admin, "old-files")).toEqual(size);

    const [fresh, filesAlone, withText] = await messagesOf(family, admin, general.id);
    expect(fresh).toMatchObject({ id: history.fresh.id, files: history.fresh.files });
    expect(filesAlone).toMatchObject({ id: history.filesAlone.id, files: [] });
    expect(filesAlone?.deletedAt).not.toBeNull();
    expect(withText).toMatchObject({ id: history.withText.id, text: "Bills", deletedAt: null });
    expect(withText?.files).toEqual([]);
    await expectOnDisk(family, history.oldFiles, false);
    await expectOnDisk(family, [history.newFile], true);
    // One event a conversation, each naming its newest message taken or changed.
    expect(family.published).toEqual([
      { type: messageDeletedEvent.type, conversationId: general.id, messageId: filesAlone?.id },
      { type: messageDeletedEvent.type, conversationId: room.id, messageId: history.inRoom.id },
      { type: messageEditedEvent.type, conversationId: general.id, messageId: withText?.id },
    ]);
    expect(clearedAudit(family)).toEqual([
      { actorMemberId: admin.member.id, details: { clearing: "old-files", ...size } },
    ]);
    // Nothing old is left to clear.
    expect(await measured(family, admin, "old-files")).toEqual({
      conversationCount: 0,
      messageCount: 0,
      fileCount: 0,
      bytes: 0,
    });
  });

  it("deletes old messages as their authors would, and keeps the new", async () => {
    const family = await clearingFamily();
    const history = await withHistory(family);
    const { admin, general } = history;
    const size = { conversationCount: 0, messageCount: 3, fileCount: 3, bytes: 123 };

    expect(await measured(family, admin, "old-messages")).toEqual(size);
    expect(await cleared(family, admin, "old-messages")).toEqual(size);

    const [fresh, ...old] = await messagesOf(family, admin, general.id);
    expect(fresh).toMatchObject({ id: history.fresh.id, files: history.fresh.files });
    for (const message of old) {
      expect(message).toMatchObject({ text: "", files: [] });
      expect(message.deletedAt).toBe(family.clock.now().toISOString());
    }
    await expectOnDisk(family, history.oldFiles, false);
    await expectOnDisk(family, [history.newFile], true);
  });

  it("deletes every conversation, and General starts again empty", async () => {
    const family = await clearingFamily();
    const history = await withHistory(family);
    const { admin } = history;
    const size = { conversationCount: 2, messageCount: 4, fileCount: 4, bytes: 128 };

    expect(await measured(family, admin, "everything")).toEqual(size);
    expect(await cleared(family, admin, "everything")).toEqual(size);

    const conversations = await conversationsOf(family, admin);
    expect(conversations.map((each) => each.kind)).toEqual(["general"]);
    expect(conversations[0]?.id).not.toBe(history.general.id);
    expect(await messagesOf(family, admin, conversations[0]?.id ?? "")).toEqual([]);
    await expectOnDisk(family, [...history.oldFiles, history.newFile], false);
  });
});
