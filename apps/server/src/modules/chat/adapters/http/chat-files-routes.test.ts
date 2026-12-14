import { randomUUID } from "node:crypto";
import {
  CHAT_MODULE_KEY,
  MESSAGE_FILES_MAX,
  messagePostedEvent,
  notificationsRoutes,
  problemMediaType,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
  type Notification,
  type NotificationPage,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import {
  ModuleDataDeletion,
  ModuleRegistry,
  type ModuleDefinition,
  type ModuleFactory,
} from "../../../../platform/modules/index.ts";
import {
  apiHeaders,
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
  type TestFileStorage,
} from "../../../../test-support/test-app.ts";
import {
  isFileOnDisk,
  uploadThroughTus,
  type UploadSource,
} from "../../../../test-support/uploads.ts";
import { MESSAGE_FILES_MAX as SERVER_MESSAGE_FILES_MAX } from "../../domain/message-content.ts";
import { chatModule } from "../../index.ts";

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface FilesFamily extends Family {
  readonly storage: TestFileStorage;
  /** Every event chat published, in order. */
  readonly published: Published[];
  /** Chat's definition as the app built it, for the platform's handlers a test runs itself. */
  definition(): ModuleDefinition;
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

/**
 * A family on its own database and data folder, so a test sees the files on disk, whose chat
 * records what it publishes.
 */
async function filesFamily(): Promise<FilesFamily> {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  cleanups.push(async () => {
    await storage.close();
    database.sqlite.close();
  });
  const published: Published[] = [];
  let built: ModuleDefinition | undefined;
  const recording: ModuleFactory = (platform) => {
    built = chatModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
    return built;
  };
  const family = await makeFamily({
    database,
    files: storage.files,
    modules: instanceModules.map((module) => (module === chatModule ? recording : module)),
  });
  cleanups.push(async () => family.close());
  return {
    ...family,
    storage,
    published,
    definition: () => {
      if (built === undefined) throw new Error("Chat was never built");
      return built;
    },
  };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

function expectRefused(response: InjectResponse, reason: string): void {
  expectProblem(response, 422, problemTypes.validationFailed);
  expect(response.json<{ reasons: string[] }>().reasons).toEqual([reason]);
}

const BASE = "/api/v1/chat";

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "HEAD" | "POST" | "PATCH" | "DELETE" | "PUT",
  url: string,
  payload?: object,
  headers: Readonly<Record<string, string>> = {},
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie, ...headers },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

async function postWith(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  body: {
    readonly text?: string;
    readonly fileIds?: readonly string[];
    readonly replyToId?: string;
  },
): Promise<InjectResponse> {
  return call(family, member, "POST", `${BASE}/conversations/${conversationId}/messages`, body);
}

async function posted(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  body: {
    readonly text?: string;
    readonly fileIds?: readonly string[];
    readonly replyToId?: string;
  },
): Promise<ChatMessage> {
  return answered<ChatMessage>(postWith(family, member, conversationId, body), 201);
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

async function general(family: Family, member: SignedInTestMember): Promise<ChatConversation> {
  const { conversations } = await answered<{ conversations: ChatConversation[] }>(
    call(family, member, "GET", `${BASE}/conversations`),
  );
  const found = conversations.find((each) => each.kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found;
}

async function privateRoom(
  family: Family,
  member: SignedInTestMember,
  others: readonly SignedInTestMember[],
): Promise<ChatConversation> {
  return answered<ChatConversation>(
    call(family, member, "POST", `${BASE}/private-rooms`, {
      name: "Secret",
      memberIds: others.map((other) => other.member.id),
    }),
    201,
  );
}

async function download(
  family: Family,
  member: SignedInTestMember,
  fileId: string,
  headers: Readonly<Record<string, string>> = {},
  method: "GET" | "HEAD" = "GET",
): Promise<InjectResponse> {
  return call(family, member, method, `${BASE}/files/${fileId}`, undefined, headers);
}

async function expectStatus(response: Promise<InjectResponse>, status: number): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
}

async function removeMember(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  await expectStatus(call(family, admin, "DELETE", `/api/v1/members/${member.member.id}`), 204);
}

async function setPermission(
  family: Family,
  parent: SignedInTestMember,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
): Promise<void> {
  await expectStatus(
    call(family, parent, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [CHAT_MODULE_KEY]: permission },
    }),
    200,
  );
}

async function notificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<Notification[]> {
  return (
    await answered<NotificationPage>(
      call(family, member, "GET", notificationsRoutes.listNotifications.path),
    )
  ).notifications;
}

/** A file named and typed as given, its bytes different from one position to the next. */
function source(name: string, mediaType: string, length = 3000): UploadSource {
  return {
    name,
    mediaType,
    content: Buffer.from(Array.from({ length }, (_, index) => (index * 7 + name.length) % 251)),
  };
}

const PDF = source("Rachunek za prąd.pdf", "application/pdf");

/** Uploads each file through tus as the member, and answers their ids in order. */
async function uploaded(
  family: Family,
  member: SignedInTestMember,
  ...sources: readonly UploadSource[]
): Promise<string[]> {
  const ids: string[] = [];
  for (const each of sources) ids.push(await uploadThroughTus(family.app, member.cookie, each));
  return ids;
}

function only<Item>(items: readonly Item[]): Item {
  const [first] = items;
  if (first === undefined || items.length !== 1) throw new Error("One was expected");
  return first;
}

describe("posting files", () => {
  it("attaches the member's uploads in the order given, with text or alone", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const { id } = await general(family, ann);
    const video = source("clip.mp4", "video/mp4");
    const [pdfId, videoId, audioId] = await uploaded(
      family,
      ann,
      PDF,
      video,
      source("voice.mp3", "audio/mpeg"),
    );
    if (pdfId === undefined || videoId === undefined || audioId === undefined) {
      throw new Error("Three uploads were expected");
    }

    const withText = await posted(family, ann, id, {
      text: " Look ",
      fileIds: [videoId, pdfId],
    });
    family.clock.advance({ ms: 1000 });
    const alone = await posted(family, ann, id, { fileIds: [audioId] });

    expect(withText.text).toBe("Look");
    expect(withText.files).toEqual([
      {
        id: videoId,
        name: "clip.mp4",
        mediaType: "video/mp4",
        size: video.content.length,
        kind: "video",
        url: `${BASE}/files/${videoId}`,
      },
      {
        id: pdfId,
        name: PDF.name,
        mediaType: "application/pdf",
        size: PDF.content.length,
        kind: "file",
        url: `${BASE}/files/${pdfId}`,
      },
    ]);
    expect(alone.text).toBe("");
    expect(alone.files.map((file) => [file.id, file.kind])).toEqual([[audioId, "audio"]]);
    expect(alone.mentionIds).toEqual([]);
    // Every member who sees the conversation sees them, in the same order.
    const listed = await messagesOf(family, ben, id);
    expect(listed.map((message) => message.files)).toEqual([alone.files, withText.files]);
    expect(SERVER_MESSAGE_FILES_MAX).toBe(MESSAGE_FILES_MAX);
  });

  it("quotes a reply's files, and lets an edit clear the text only of a message with files", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileIds = await uploaded(family, ann, PDF, source("b.txt", "text/plain"));
    const withFiles = await posted(family, ann, id, { text: "Bills", fileIds });
    const plain = await posted(family, ann, id, { text: "Hello" });

    const reply = await posted(family, ann, id, { text: "Paid", replyToId: withFiles.id });
    expect(reply.replyTo).toEqual({
      messageId: withFiles.id,
      authorId: ann.member.id,
      text: "Bills",
      fileCount: 2,
      firstFileName: PDF.name,
      deleted: false,
    });

    const edited = await answered<ChatMessage>(
      call(family, ann, "PATCH", `${BASE}/messages/${withFiles.id}`, { text: "  " }),
    );
    expect(edited.text).toBe("");
    expect(edited.files).toEqual(withFiles.files);
    expectRefused(
      await call(family, ann, "PATCH", `${BASE}/messages/${plain.id}`, { text: "" }),
      "message-empty",
    );
  });

  it("refuses neither text nor files, too many, one twice, and one not usable, posting nothing", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const [own, other] = await uploaded(family, ann, PDF, source("b.pdf", "application/pdf"));
    const [bens] = await uploaded(family, ben, source("ben.pdf", "application/pdf"));
    if (own === undefined || other === undefined || bens === undefined) {
      throw new Error("Uploads were expected");
    }
    const eleven = Array.from({ length: MESSAGE_FILES_MAX + 1 }, () => randomUUID());

    expectRefused(await postWith(family, ann, id, {}), "message-empty");
    expectRefused(await postWith(family, ann, id, { text: "  ", fileIds: [] }), "message-empty");
    expectRefused(await postWith(family, ann, id, { fileIds: eleven }), "too-many-files");
    expectRefused(await postWith(family, ann, id, { fileIds: [own, own] }), "duplicate-file");
    expectRefused(await postWith(family, ann, id, { fileIds: [randomUUID()] }), "file-not-usable");
    // Another member's upload, even beside one's own: nothing is claimed.
    expectRefused(
      await postWith(family, ann, id, { text: "Mine", fileIds: [own, bens] }),
      "file-not-usable",
    );
    expect(await messagesOf(family, ann, id)).toEqual([]);

    // The refusals left every upload as it was, for its owner to send.
    await posted(family, ann, id, { fileIds: [own] });
    await posted(family, ben, id, { fileIds: [bens] });
    // A file attached already can't be attached again.
    expectRefused(await postWith(family, ann, id, { fileIds: [own] }), "file-not-usable");
    // An upload past its lifetime can't be attached.
    family.clock.advance({ days: 2 });
    expectRefused(await postWith(family, ann, id, { fileIds: [other] }), "file-not-usable");
    expect(await messagesOf(family, ann, id)).toHaveLength(2);
  });

  it("answers conversation-closed in a direct message whose other member was removed", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const direct = await answered<ChatConversation>(
      call(family, ann, "POST", `${BASE}/direct-messages`, { memberId: ben.member.id }),
      201,
    );
    const fileIds = await uploaded(family, ann, PDF);
    await removeMember(family, admin, ben);

    expectProblem(
      await postWith(family, ann, direct.id, { fileIds }),
      409,
      problemTypes.conversationClosed,
    );
    expect(await messagesOf(family, ann, direct.id)).toEqual([]);
  });

  it("tells only the conversation's audience, and notifies of a message of files alone", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child", displayName: "Ann" });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const cat = await family.makeSignedInMember({ role: "child" });
    const room = await privateRoom(family, ann, [ben]);
    const fileIds = await uploaded(family, ann, PDF, source("b.pdf", "application/pdf"));

    // Later than Ben joined the room, so the message is unread for him.
    family.clock.advance({ ms: 1000 });
    const message = await posted(family, ann, room.id, { fileIds });

    expect(family.published.filter((each) => each.event.type === messagePostedEvent.type)).toEqual([
      {
        event: { type: messagePostedEvent.type, conversationId: room.id, messageId: message.id },
        options: { audience: { kind: "members", memberIds: [ann.member.id, ben.member.id] } },
      },
    ]);
    expect(await notificationsOf(family, ben)).toEqual([
      expect.objectContaining({
        itemId: room.id,
        bodyKey: "notifications.newFiles",
        params: { context: "room", conversation: "Secret", author: "Ann", count: 2 },
      }),
    ]);
    expect(await notificationsOf(family, cat)).toEqual([]);

    // A second message unread counts the messages again.
    family.clock.advance({ ms: 1000 });
    await posted(family, ann, room.id, { fileIds: await uploaded(family, ann, PDF) });
    expect(await notificationsOf(family, ben)).toEqual([
      expect.objectContaining({
        bodyKey: "notifications.privateMessage.body",
        params: expect.objectContaining({ count: 2 }),
      }),
    ]);
  });
});

describe("downloading a file", () => {
  it.each([
    ["a PDF", source("doc.pdf", "application/pdf"), "application/pdf"],
    ["an SVG", source("logo.svg", "image/svg+xml"), "image/svg+xml"],
    ["a page", source("page.html", "text/html"), "text/html"],
    ["an image", source("photo.png", "image/png"), "image/png"],
    ["a video", source("clip.mp4", "video/mp4"), "video/mp4"],
    ["an audio file", source("voice.mp3", "audio/mpeg"), "audio/mpeg"],
    [
      "a type with parameters",
      source("note.txt", "text/plain; charset=utf-8"),
      "application/octet-stream",
    ],
  ])("streams %s, always as an attachment the browser mustn't sniff", async (_case, file, type) => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileId = only(await uploaded(family, ann, file));
    await posted(family, ann, id, { fileIds: [fileId] });

    const response = await download(family, ben, fileId);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.rawPayload.equals(file.content)).toBe(true);
    expect(response.headers).toMatchObject({
      "content-type": type,
      "content-length": String(file.content.length),
      "x-content-type-options": "nosniff",
      etag: `"${fileId}"`,
      "cache-control": "private, no-cache",
    });
    expect(response.headers["content-disposition"]).toBe(
      `attachment; filename="${file.name}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    );
  });

  it("answers a range, one past the end, a copy the caller holds, and HEAD", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileId = only(await uploaded(family, ann, PDF));
    await posted(family, ann, id, { fileIds: [fileId] });
    const size = PDF.content.length;

    const ranged = await download(family, ann, fileId, { range: "bytes=10-19" });
    expect(ranged.statusCode).toBe(206);
    expect(ranged.rawPayload.equals(PDF.content.subarray(10, 20))).toBe(true);
    expect(ranged.headers["content-range"]).toBe(`bytes 10-19/${String(size)}`);
    expect(ranged.headers["content-disposition"]).toMatch(/^attachment;/);

    const past = await download(family, ann, fileId, { range: `bytes=${String(size)}-` });
    expect(past.statusCode).toBe(416);
    expect(past.headers["content-range"]).toBe(`bytes */${String(size)}`);

    const held = await download(family, ann, fileId, { "if-none-match": `"${fileId}"` });
    expect(held.statusCode).toBe(304);
    expect(held.rawPayload.length).toBe(0);

    const head = await download(family, ann, fileId, {}, "HEAD");
    expect(head.statusCode).toBe(200);
    expect(head.rawPayload.length).toBe(0);
    expect(head.headers).toMatchObject({
      "content-length": String(size),
      "content-type": "application/pdf",
    });
    expect(head.headers["content-disposition"]).toMatch(/^attachment;/);
  });

  it("answers not-found to whoever doesn't see the conversation, Parents and admins included", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await privateRoom(family, ann, [ben]);
    const fileId = only(await uploaded(family, ann, PDF));
    await posted(family, ann, room.id, { fileIds: [fileId] });
    const unknown = await download(family, ann, randomUUID());
    expectProblem(unknown, 404, problemTypes.notFound);

    expect((await download(family, ben, fileId)).statusCode).toBe(200);
    for (const outsider of [admin, parent]) {
      for (const method of ["GET", "HEAD"] as const) {
        const response = await download(family, outsider, fileId, {}, method);
        expect(response.statusCode, method).toBe(404);
        expect(response.headers["etag"]).toBeUndefined();
      }
      expect((await download(family, outsider, fileId)).json()).toEqual(unknown.json());
    }
    // Nor does the generic route serve a chat file, to anyone.
    for (const member of [ann, admin]) {
      expectProblem(
        await call(family, member, "GET", `/api/v1/files/${fileId}`),
        404,
        problemTypes.notFound,
      );
    }
    // A malformed id is the contract's to refuse.
    expect((await download(family, ann, "not-a-file")).statusCode).toBe(400);
  });

  it("answers module-switched-off while chat is off, and refuses a member whose permission is none", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileId = only(await uploaded(family, ann, PDF));
    await posted(family, ann, id, { fileIds: [fileId] });
    const switchTo = async (on: boolean) => {
      await expectStatus(
        call(family, admin, "PUT", `/api/v1/modules/${CHAT_MODULE_KEY}/switch`, { on }),
        200,
      );
    };

    await setPermission(family, admin, ann, "view");
    expect((await download(family, ann, fileId)).statusCode).toBe(200);
    await setPermission(family, admin, ann, "none");
    expectProblem(await download(family, ann, fileId), 403, problemTypes.modulePermissionTooLow);

    await switchTo(false);
    expectProblem(await download(family, admin, fileId), 404, problemTypes.moduleSwitchedOff);
    // Off, chat still owns its files: the generic route doesn't serve them either.
    expectProblem(
      await call(family, admin, "GET", `/api/v1/files/${fileId}`),
      404,
      problemTypes.notFound,
    );
    await switchTo(true);
    expect((await download(family, admin, fileId)).statusCode).toBe(200);
  });
});

describe("deleting files", () => {
  it("removes a deleted message's files from the database at once and from disk after", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileIds = await uploaded(family, ann, PDF, source("b.pdf", "application/pdf"));
    const message = await posted(family, ann, id, { text: "Bills", fileIds });
    const kept = only(await uploaded(family, ann, PDF));
    await posted(family, ann, id, { fileIds: [kept] });

    await expectStatus(call(family, ann, "DELETE", `${BASE}/messages/${message.id}`), 204);
    await family.files.unlinkPending();

    const shown = (await messagesOf(family, ann, id)).find((each) => each.id === message.id);
    expect(shown?.files).toEqual([]);
    for (const fileId of fileIds) {
      expectProblem(await download(family, ann, fileId), 404, problemTypes.notFound);
      expect(family.files.getFile(family.familyId, fileId)).toBeUndefined();
      expect(await isFileOnDisk(family.storage.dataDir, fileId)).toBe(false);
    }
    expect(await isFileOnDisk(family.storage.dataDir, kept)).toBe(true);
  });

  it("keeps a deleted message's file on disk while a snapshot holds the storage, until released", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileId = only(await uploaded(family, ann, PDF));
    const message = await posted(family, ann, id, { fileIds: [fileId] });
    const hold = family.files.takeSnapshotHold();

    await expectStatus(call(family, ann, "DELETE", `${BASE}/messages/${message.id}`), 204);
    await family.files.unlinkPending();

    expectProblem(await download(family, ann, fileId), 404, problemTypes.notFound);
    expect(await isFileOnDisk(family.storage.dataDir, fileId)).toBe(true);

    hold.release();
    await family.files.unlinkPending();
    expect(await isFileOnDisk(family.storage.dataDir, fileId)).toBe(false);
  });

  it("removes a deleted conversation's files, and those of one its last member leaves", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const deleted = await privateRoom(family, ann, [ben]);
    const left = await privateRoom(family, ann, [ben]);
    const deletedFile = only(await uploaded(family, ann, PDF));
    const leftFile = only(await uploaded(family, ben, PDF));
    await posted(family, ann, deleted.id, { fileIds: [deletedFile] });
    await posted(family, ben, left.id, { fileIds: [leftFile] });

    await expectStatus(call(family, ann, "DELETE", `${BASE}/conversations/${deleted.id}`), 204);
    for (const member of [ann, ben]) {
      await expectStatus(
        call(family, member, "DELETE", `${BASE}/conversations/${left.id}/membership`),
        204,
      );
    }
    await family.files.unlinkPending();

    for (const fileId of [deletedFile, leftFile]) {
      expect(family.files.getFile(family.familyId, fileId)).toBeUndefined();
      expect(await isFileOnDisk(family.storage.dataDir, fileId)).toBe(false);
    }
  });

  it("removes every chat file when chat's data is deleted", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const room = await privateRoom(family, ann, [ben]);
    const fileIds = [...(await uploaded(family, ann, PDF)), ...(await uploaded(family, ben, PDF))];
    await posted(family, ann, id, { fileIds: fileIds.slice(0, 1) });
    await posted(family, ben, room.id, { fileIds: fileIds.slice(1) });

    await new ModuleDataDeletion({
      registry: new ModuleRegistry([family.definition()]),
      database: family.database,
      familyId: family.familyId,
      files: family.files,
      notifications: { deleteForModule: () => undefined },
      logger: silentLogger,
    }).delete(CHAT_MODULE_KEY);

    for (const fileId of fileIds) {
      expect(family.files.getFile(family.familyId, fileId)).toBeUndefined();
      expect(await isFileOnDisk(family.storage.dataDir, fileId)).toBe(false);
    }
  });

  it("removes a removed member's files only with the private rooms left empty, and their unsent uploads", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const room = await privateRoom(family, ann, [ben]);
    const [inGeneral, inRoom, unsent] = await uploaded(
      family,
      ann,
      PDF,
      source("b.pdf", "application/pdf"),
      source("c.pdf", "application/pdf"),
    );
    if (inGeneral === undefined || inRoom === undefined || unsent === undefined) {
      throw new Error("Uploads were expected");
    }
    await posted(family, ann, id, { fileIds: [inGeneral] });
    await posted(family, ann, room.id, { fileIds: [inRoom] });
    // Ben leaves, so the room is Ann's alone and goes with her.
    await expectStatus(
      call(family, ben, "DELETE", `${BASE}/conversations/${room.id}/membership`),
      204,
    );

    await removeMember(family, admin, ann);
    await family.files.unlinkPending();

    expect((await download(family, ben, inGeneral)).statusCode).toBe(200);
    for (const fileId of [inRoom, unsent]) {
      expect(family.files.getFile(family.familyId, fileId)).toBeUndefined();
      expect(await isFileOnDisk(family.storage.dataDir, fileId)).toBe(false);
    }
  });
});

describe("storage use", () => {
  it("counts each author's attached files for an admin, a removed member's too", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    await posted(family, ann, id, {
      fileIds: await uploaded(
        family,
        ann,
        source("a.pdf", "application/pdf", 100),
        source("b.pdf", "application/pdf", 50),
      ),
    });
    // An upload never sent isn't counted.
    await uploaded(family, admin, PDF);
    await removeMember(family, admin, ann);

    const use = await answered<{ modules: unknown[] }>(
      call(family, admin, "GET", "/api/v1/settings/files/storage-use"),
    );

    expect(use.modules).toEqual([
      {
        key: CHAT_MODULE_KEY,
        totalBytes: 150,
        members: [{ memberId: ann.member.id, bytes: 150, fileCount: 2 }],
      },
    ]);
  });
});
