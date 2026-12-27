import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CHAT_MODULE_KEY,
  chatRoutes,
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
import sharp, { type Metadata } from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { loadConfig } from "../../../../platform/config.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import {
  MediaProcessingBusy,
  ModuleDataDeletion,
  ModuleRegistry,
  type ModuleDefinition,
  type ModuleFactory,
  type ModuleMedia,
} from "../../../../platform/modules/index.ts";
import { mediaFixtures, probedTags } from "../../../../test-support/media.ts";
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
import { ListFiles } from "../../application/list-files.ts";
import { MESSAGE_FILES_MAX as SERVER_MESSAGE_FILES_MAX } from "../../domain/message-content.ts";
import { chatModule } from "../../index.ts";
import { SqliteChatRepository } from "../sqlite/sqlite-chat-repository.ts";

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
 * records what it publishes. `media` wraps the platform's media, which runs sharp and ffmpeg for
 * real, such as to make it busy.
 */
async function filesFamily(
  wrapping: { readonly media?: (media: ModuleMedia) => ModuleMedia } = {},
): Promise<FilesFamily> {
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
      media: wrapping.media?.(platform.media) ?? platform.media,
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
    // The media's work folder is in the storage's data folder, as in the server.
    config: { ...loadConfig({}), dataDir: storage.dataDir },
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

/** A file's fields when the server kept it as sent, making no copies. */
const NO_COPIES = { thumbnailUrl: null, displayUrl: null, width: null, height: null } as const;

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
        ...NO_COPIES,
      },
      {
        id: pdfId,
        name: PDF.name,
        mediaType: "application/pdf",
        size: PDF.content.length,
        kind: "file",
        url: `${BASE}/files/${pdfId}`,
        ...NO_COPIES,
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
      link: null,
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
      madeThrough: { deleteForModule: () => undefined },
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

    expect(use.modules).toContainEqual({
      key: CHAT_MODULE_KEY,
      totalBytes: 150,
      members: [{ memberId: ann.member.id, bytes: 150, fileCount: 2 }],
    });
  });
});

/** A media fixture (test-fixtures/media/README.md) as a member picks it, named and typed as given. */
async function fixtureSource(file: string, name: string, mediaType: string): Promise<UploadSource> {
  return { name, mediaType, content: await readFile(join(mediaFixtures, file)) };
}

/** A phone's photo of `width` by `height`, with its make and model in its EXIF. */
async function photo(name: string, width: number, height: number): Promise<UploadSource> {
  const content = await sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 } },
  })
    .jpeg()
    .withExif({ IFD0: { Make: "Phone", Model: "One" } })
    .toBuffer();
  return { name, mediaType: "image/jpeg", content };
}

const OLD_PHOTO = "photo-orientation6-gps-icc.jpg";

async function copy(
  family: Family,
  member: SignedInTestMember,
  fileId: string,
  which: "thumbnail" | "display",
  method: "GET" | "HEAD" = "GET",
): Promise<InjectResponse> {
  return call(family, member, method, `${BASE}/files/${fileId}/${which}`);
}

/** The stored ids of the file's copies, as chat's row keeps them. */
function copyIdsOf(family: Family, fileId: string): string[] {
  const row = family.database.sqlite
    .prepare<[string], { thumbnail_file_id: string | null; display_file_id: string | null }>(
      "SELECT thumbnail_file_id, display_file_id FROM chat_message_files WHERE file_id = ?",
    )
    .get(fileId);
  return [row?.thumbnail_file_id, row?.display_file_id].filter((id) => typeof id === "string");
}

/** Every file the storage port has a row of, sorted. */
function storedFileIds(family: Family): string[] {
  return family.database.sqlite
    .prepare<[], { id: string }>("SELECT id FROM files ORDER BY id")
    .all()
    .map((row) => row.id);
}

/** Every file in the storage's `files/` folder, sorted, once pending unlinks ran. */
async function filesOnDisk(family: FilesFamily): Promise<string[]> {
  await family.files.unlinkPending();
  return (await readdir(join(family.storage.dataDir, "files"))).toSorted();
}

async function metadataOf(response: InjectResponse): Promise<Metadata> {
  return sharp(response.rawPayload).metadata();
}

async function listedFiles(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  parameters: Readonly<Record<string, string>> = {},
) {
  const query = new URLSearchParams(parameters).toString();
  return chatRoutes.listFiles.responses[200].parse(
    await answered(
      call(family, member, "GET", `${BASE}/conversations/${conversationId}/files?${query}`),
    ),
  );
}

describe("a conversation's files", () => {
  it("lists them the newest message's first, by group or by name, without a deleted message's", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const older = await posted(family, ann, id, {
      fileIds: await uploaded(
        family,
        ann,
        await photo("Łazienki.jpg", 30, 20),
        source("clip.mp4", "Video/MP4"),
        source("voice.mp3", "audio/mpeg"),
        // The server can't prepare it, so it shows as a file.
        source("broken.png", "image/png"),
      ),
    });
    family.clock.advance({ ms: 1 });
    const newer = await posted(family, ann, id, { fileIds: await uploaded(family, ann, PDF) });
    family.clock.advance({ ms: 1 });
    const deleted = await posted(family, ann, id, { fileIds: await uploaded(family, ann, PDF) });
    await expectStatus(call(family, ann, "DELETE", `${BASE}/messages/${deleted.id}`), 204);

    const all = await listedFiles(family, ann, id);
    expect(all.files).toEqual(
      [newer, older].flatMap((message) =>
        message.files.map((file) => ({
          file,
          messageId: message.id,
          authorId: ann.member.id,
          createdAt: message.createdAt,
        })),
      ),
    );
    expect(all).toMatchObject({ total: 5, nextCursor: null });

    const photosAndVideos = await listedFiles(family, ann, id, { group: "photos-and-videos" });
    expect(photosAndVideos.files.map(({ file }) => file.kind)).toEqual(["image", "video"]);
    const otherFiles = await listedFiles(family, ann, id, { group: "other-files" });
    expect(otherFiles.files.map(({ file }) => file.kind)).toEqual(["file", "audio", "file"]);

    const named = await listedFiles(family, ann, id, { query: "lazienki" });
    expect(named.files.map(({ file }) => file.name)).toEqual(["Łazienki.jpg"]);
  });

  it("pages them, also within one message", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const { files } = await posted(family, ann, id, {
      fileIds: await uploaded(
        family,
        ann,
        source("a.txt", "text/plain"),
        source("b.txt", "text/plain"),
        source("c.txt", "text/plain"),
      ),
    });
    const chats = new SqliteChatRepository(family.database.db);
    const members = { find: () => undefined, list: () => [], permissionOf: () => "edit" as const };
    const actor = { ...ann.member, memberId: ann.member.id, permission: "edit" as const };
    const familyId = chats.findForMember(ann.member.id, id)?.familyId ?? "";
    const inTwos = new ListFiles({ chats, members }, 2);

    const first = inTwos.execute({ ...actor, familyId }, id, {});
    const second = inTwos.execute({ ...actor, familyId }, id, { cursor: first.nextCursor ?? "" });

    expect([first, second].map((page) => page.files.map(({ file }) => file.id))).toEqual([
      files.slice(0, 2).map((file) => file.id),
      files.slice(2).map((file) => file.id),
    ]);
    expect(second).toMatchObject({ total: 3, nextCursor: null });
    expectProblem(
      await call(family, ann, "GET", `${BASE}/conversations/${id}/files?cursor=not-a-cursor`),
      422,
      problemTypes.validationFailed,
    );
  });
});

describe("images and video", () => {
  it("makes a photo's copies, shown inline, and keeps its original upright with only its colour profile", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const uploadIds = await uploaded(
      family,
      ann,
      await fixtureSource(OLD_PHOTO, "IMG_0042.jpg", "image/jpeg"),
      await photo("Wide.jpg", 2000, 1000),
    );

    const message = await posted(family, ann, id, { fileIds: uploadIds });

    const [upright, wide] = message.files;
    if (upright === undefined || wide === undefined) throw new Error("Two files were expected");
    expect(message.files).toEqual([
      {
        id: upright.id,
        name: "IMG_0042.jpg",
        mediaType: "image/jpeg",
        size: expect.any(Number),
        kind: "image",
        url: `${BASE}/files/${upright.id}`,
        thumbnailUrl: `${BASE}/files/${upright.id}/thumbnail`,
        displayUrl: `${BASE}/files/${upright.id}/display`,
        width: 240,
        height: 320,
      },
      expect.objectContaining({ name: "Wide.jpg", kind: "image", width: 2000, height: 1000 }),
    ]);
    // The prepared originals stand in the uploads' place; the files as sent are gone.
    for (const [index, uploadId] of uploadIds.entries()) {
      expect(message.files[index]?.id).not.toBe(uploadId);
    }
    expect(await filesOnDisk(family)).toEqual(
      [
        upright.id,
        wide.id,
        ...copyIdsOf(family, upright.id),
        ...copyIdsOf(family, wide.id),
      ].toSorted(),
    );

    for (const [file, sizes] of [
      [upright, { thumbnail: [240, 320], display: [240, 320] }],
      [wide, { thumbnail: [400, 200], display: [1600, 800] }],
    ] as const) {
      for (const which of ["thumbnail", "display"] as const) {
        const response = await copy(family, ben, file.id, which);
        expect(response.statusCode, response.body).toBe(200);
        expect(response.headers).toMatchObject({
          "content-type": "image/webp",
          "x-content-type-options": "nosniff",
        });
        expect(response.headers["content-disposition"]).toMatch(/^inline;/);
        const metadata = await metadataOf(response);
        expect([metadata.format, metadata.width, metadata.height]).toEqual([
          "webp",
          ...sizes[which],
        ]);
        expect(metadata.exif).toBeUndefined();
      }
      const head = await copy(family, ben, file.id, "thumbnail", "HEAD");
      expect(head.statusCode).toBe(200);
      expect(head.rawPayload.length).toBe(0);

      const original = await download(family, ben, file.id);
      expect(original.statusCode).toBe(200);
      expect(original.headers["content-type"]).toBe("image/jpeg");
      expect(original.headers["content-disposition"]).toMatch(/^attachment;/);
      expect(original.rawPayload.length).toBe(file.size);
      const metadata = await metadataOf(original);
      expect([metadata.format, metadata.width, metadata.height]).toEqual([
        "jpeg",
        file.width,
        file.height,
      ]);
      expect(metadata.exif).toBeUndefined();
      expect([undefined, 1]).toContain(metadata.orientation);
    }
    expect((await metadataOf(await download(family, ben, upright.id))).icc).toBeDefined();
  });

  it("sends a HEIC's original as a JPEG named .jpg, with its copies", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileIds = await uploaded(
      family,
      ann,
      await fixtureSource("photo-gps-icc.heic", "IMG_0043.HEIC", "image/heic"),
    );

    const file = only((await posted(family, ann, id, { fileIds })).files);

    expect(file).toMatchObject({
      name: "IMG_0043.jpg",
      mediaType: "image/jpeg",
      kind: "image",
      width: 240,
      height: 320,
    });
    const original = await download(family, ann, file.id);
    expect(original.headers["content-type"]).toBe("image/jpeg");
    expect(original.headers["content-disposition"]).toBe(
      `attachment; filename="IMG_0043.jpg"; filename*=UTF-8''IMG_0043.jpg`,
    );
    const metadata = await metadataOf(original);
    expect([metadata.format, metadata.width, metadata.height]).toEqual(["jpeg", 240, 320]);
    expect(metadata.exif).toBeUndefined();
    expect((await copy(family, ann, file.id, "display")).headers["content-type"]).toBe(
      "image/webp",
    );
  });

  it("strips a video's location and makes its poster's copies", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const uploadId = only(
      await uploaded(
        family,
        ann,
        await fixtureSource("video-h264-loci.mp4", "clip.mp4", "video/mp4"),
      ),
    );

    const file = only((await posted(family, ann, id, { fileIds: [uploadId] })).files);

    expect(file).toMatchObject({
      name: "clip.mp4",
      mediaType: "video/mp4",
      kind: "video",
      thumbnailUrl: `${BASE}/files/${file.id}/thumbnail`,
      displayUrl: `${BASE}/files/${file.id}/display`,
      width: 320,
      height: 180,
    });
    expect(file.id).not.toBe(uploadId);
    const original = await download(family, ann, file.id);
    expect(original.headers["content-type"]).toBe("video/mp4");
    expect(original.headers["content-disposition"]).toMatch(/^attachment;/);
    const probed = await probedTags(join(family.storage.dataDir, "files", file.id));
    expect(JSON.stringify(probed)).not.toMatch(/location|make|model|52\.22|samsung/iu);
    const poster = await copy(family, ann, file.id, "thumbnail");
    expect(poster.headers["content-type"]).toBe("image/webp");
    expect(poster.headers["content-disposition"]).toMatch(/^inline;/);
  });

  it("answers not-found for a copy unknown, not seen, of a deleted message, or never made", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const room = await privateRoom(family, ann, [ben]);
    const [inRoom, inGeneral, pdf] = await uploaded(
      family,
      ann,
      await photo("a.jpg", 300, 200),
      await photo("b.jpg", 300, 200),
      PDF,
    );
    if (inRoom === undefined || inGeneral === undefined || pdf === undefined) {
      throw new Error("Uploads were expected");
    }
    const roomFile = only((await posted(family, ann, room.id, { fileIds: [inRoom] })).files);
    const deleted = await posted(family, ann, id, { fileIds: [inGeneral] });
    const plain = only((await posted(family, ann, id, { fileIds: [pdf] })).files);
    const deletedFile = only(deleted.files);
    await expectStatus(call(family, ann, "DELETE", `${BASE}/messages/${deleted.id}`), 204);

    for (const which of ["thumbnail", "display"] as const) {
      expect((await copy(family, ben, roomFile.id, which)).statusCode).toBe(200);
      expectProblem(await copy(family, ann, randomUUID(), which), 404, problemTypes.notFound);
      for (const method of ["GET", "HEAD"] as const) {
        expect((await copy(family, admin, roomFile.id, which, method)).statusCode).toBe(404);
      }
      expectProblem(await copy(family, ann, deletedFile.id, which), 404, problemTypes.notFound);
      expectProblem(await copy(family, ann, plain.id, which), 404, problemTypes.notFound);
    }
    expect(plain).toMatchObject({ kind: "file", ...NO_COPIES });
    // Nor does the generic route serve a copy, to anyone.
    for (const copyId of copyIdsOf(family, roomFile.id)) {
      for (const member of [ann, admin]) {
        expectProblem(
          await call(family, member, "GET", `/api/v1/files/${copyId}`),
          404,
          problemTypes.notFound,
        );
      }
    }
  });

  it("removes the copies with a deleted message and a deleted conversation", async () => {
    const family = await filesFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const room = await privateRoom(family, ann, [ben]);
    const [inGeneral, inRoom] = await uploaded(
      family,
      ann,
      await photo("a.jpg", 300, 200),
      await photo("b.jpg", 300, 200),
    );
    if (inGeneral === undefined || inRoom === undefined) throw new Error("Uploads were expected");
    const message = await posted(family, ann, id, { fileIds: [inGeneral] });
    await posted(family, ann, room.id, { fileIds: [inRoom] });
    expect(storedFileIds(family)).toHaveLength(6);

    await expectStatus(call(family, ann, "DELETE", `${BASE}/messages/${message.id}`), 204);
    await expectStatus(call(family, ann, "DELETE", `${BASE}/conversations/${room.id}`), 204);

    expect(storedFileIds(family)).toEqual([]);
    expect(await filesOnDisk(family)).toEqual([]);
  });

  it("counts the copies in their author's storage use", async () => {
    const family = await filesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const file = only(
      (
        await posted(family, ann, id, {
          fileIds: await uploaded(family, ann, await photo("a.jpg", 300, 200)),
        })
      ).files,
    );
    const bytes = [file.id, ...copyIdsOf(family, file.id)]
      .map((fileId) => family.files.getFile(family.familyId, fileId)?.size ?? 0)
      .reduce((total, size) => total + size, 0);

    const use = await answered<{ modules: unknown[] }>(
      call(family, admin, "GET", "/api/v1/settings/files/storage-use"),
    );

    expect(use.modules).toContainEqual({
      key: CHAT_MODULE_KEY,
      totalBytes: bytes,
      // The copies add to the bytes, not to the files the member sent.
      members: [{ memberId: ann.member.id, bytes, fileCount: 1 }],
    });
  });
});

/** A family whose media runs `between` once, after preparing the next file. */
async function racingFamily(): Promise<{
  readonly family: FilesFamily;
  readonly between: (work: () => Promise<void>) => void;
}> {
  let pending: (() => Promise<void>) | undefined;
  const family = await filesFamily({
    media: (media) => ({
      prepare: async (file, store) => {
        const prepared = await media.prepare(file, store);
        const work = pending;
        pending = undefined;
        await work?.();
        return prepared;
      },
    }),
  });
  return {
    family,
    between: (work) => {
      pending = work;
    },
  };
}

describe("a post whose files can't be attached", () => {
  it("leaves no file made when another post claimed the upload in between", async () => {
    const { family, between } = await racingFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileIds = await uploaded(family, ann, await photo("a.jpg", 300, 200));
    let winner: ChatMessage | undefined;
    between(async () => {
      winner = await posted(family, ann, id, { fileIds });
    });

    expectRefused(await postWith(family, ann, id, { text: "Mine", fileIds }), "file-not-usable");

    const won = only(winner?.files ?? []);
    expect((await messagesOf(family, ann, id)).map((message) => message.id)).toEqual([winner?.id]);
    const kept = [won.id, ...copyIdsOf(family, won.id)].toSorted();
    expect(storedFileIds(family)).toEqual(kept);
    expect(await filesOnDisk(family)).toEqual(kept);
  });

  it("leaves no file made, and the upload unclaimed, when the post's transaction fails", async () => {
    const { family, between } = await racingFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const question = await posted(family, ann, id, { text: "Which one?" });
    const fileIds = await uploaded(family, ann, await photo("a.jpg", 300, 200));
    between(async () => {
      await expectStatus(call(family, ann, "DELETE", `${BASE}/messages/${question.id}`), 204);
    });

    expectProblem(
      await postWith(family, ann, id, { fileIds, replyToId: question.id }),
      404,
      problemTypes.notFound,
    );

    expect(storedFileIds(family)).toEqual(fileIds);
    expect(await filesOnDisk(family)).toEqual(fileIds);
    expect(only((await posted(family, ann, id, { fileIds })).files).kind).toBe("image");
  });

  it("answers busy with Retry-After, leaving no file made and the uploads unclaimed", async () => {
    let busy = true;
    let prepared = 0;
    const family = await filesFamily({
      media: (media) => ({
        prepare: async (file, store) => {
          prepared += 1;
          // The second file waited too long for the media slot, after the first was made.
          if (busy && prepared === 2) throw new MediaProcessingBusy(7);
          return media.prepare(file, store);
        },
      }),
    });
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const fileIds = await uploaded(
      family,
      ann,
      await photo("a.jpg", 300, 200),
      await photo("b.jpg", 300, 200),
    );

    const refused = await postWith(family, ann, id, { fileIds });

    expectProblem(refused, 503, problemTypes.busy);
    expect(refused.headers["retry-after"]).toBe("7");
    expect(prepared).toBe(2);
    expect(await messagesOf(family, ann, id)).toEqual([]);
    expect(storedFileIds(family)).toEqual(fileIds.toSorted());
    expect(await filesOnDisk(family)).toEqual(fileIds.toSorted());

    busy = false;
    const message = await posted(family, ann, id, { fileIds });
    expect(message.files.map((file) => file.kind)).toEqual(["image", "image"]);
  });
});
