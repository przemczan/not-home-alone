import { randomUUID } from "node:crypto";
import { conversationChangedEvent, readPositionChangedEvent } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../test-support/unused-disk-space.ts";
import { noMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import type { Conversation } from "../../domain/conversation.ts";
import type { Message, MessageFile } from "../../domain/message.ts";
import type { ReadPosition } from "../../domain/read-position.ts";
import { chatModule } from "../../index.ts";
import { deleteChatData, SqliteChatRepository } from "./sqlite-chat-repository.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../test-support/unused-webhook-ports.ts";
import { UploadClaims } from "../../../../platform/storage/uploads/module-uploads.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

function openDatabase(): Database {
  const opened = migratedDatabase();
  databases.push(opened);
  return opened;
}

interface FamilyRows {
  readonly familyId: string;
  readonly ann: string;
  readonly ben: string;
  readonly cat: string;
}

/** A family with three members, inserted directly. */
function familyWithMembers({ sqlite }: Database, username: string): FamilyRows {
  const at = Date.now();
  const rows = {
    familyId: randomUUID(),
    ann: randomUUID(),
    ben: randomUUID(),
    cat: randomUUID(),
  };
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(rows.familyId, at);
  const member = sqlite.prepare(
    "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, ?, 'red')",
  );
  for (const name of ["ann", "ben", "cat"] as const) {
    member.run(rows[name], rows.familyId, `${username}-${name}`, at);
  }
  return rows;
}

function room(
  rows: FamilyRows,
  kind: "family-room" | "private-room",
  memberIds: readonly string[] = [],
  at = 1000,
): Conversation {
  return {
    id: randomUUID(),
    familyId: rows.familyId,
    kind,
    name: kind === "family-room" ? "Holidays" : "Secret",
    createdBy: rows.ann,
    createdAt: new Date(at),
    updatedAt: new Date(at),
    lastMessageAt: null,
    lastMessage: null,
    memberIds,
    pinnedCount: 0,
  };
}

function direct(rows: FamilyRows, from: string, to: string): Conversation {
  return {
    id: randomUUID(),
    familyId: rows.familyId,
    kind: "direct",
    name: null,
    createdBy: from,
    createdAt: new Date(1000),
    updatedAt: new Date(1000),
    lastMessageAt: null,
    lastMessage: null,
    memberIds: [from, to],
    pinnedCount: 0,
  };
}

const noteLink = { module: "notes", itemId: "note-1" };

function message(conversation: Conversation, authorId: string, at: number, text = "Hi"): Message {
  return {
    id: randomUUID(),
    familyId: conversation.familyId,
    conversationId: conversation.id,
    authorId,
    text,
    createdAt: new Date(at),
    editedAt: null,
    deletedAt: null,
    deletedBy: null,
    replyToId: null,
    link: null,
    postedByModule: null,
  };
}

/** Mentions, reactions and a pin on the message, by the family's members. */
function decorate(
  chats: SqliteChatRepository,
  rows: FamilyRows,
  conversation: Conversation,
  posted: Message,
): void {
  chats.replaceMentions(rows.familyId, conversation.id, posted.id, [rows.ben, rows.cat]);
  for (const [memberId, emoji, at] of [
    [rows.ben, "👍", 2000],
    [rows.cat, "❤️", 2001],
  ] as const) {
    chats.addReaction({
      familyId: rows.familyId,
      conversationId: conversation.id,
      messageId: posted.id,
      memberId,
      emoji,
      createdAt: new Date(at),
    });
  }
  chats.pin(rows.familyId, conversation.id, posted.id, rows.ben, new Date(3000));
}

/** A stored file's row of the family, as the storage port keeps it, inserted directly. */
function storedFile({ sqlite }: Database, rows: FamilyRows, name: string, size: number): string {
  const id = randomUUID();
  sqlite
    .prepare(
      "INSERT INTO files (id, family_id, name, media_type, size, owner_member_id, created_at) VALUES (?, ?, ?, 'application/pdf', ?, ?, 1)",
    )
    .run(id, rows.familyId, name, size, rows.ann);
  return id;
}

/** Attaches new stored files to the message, in order, each of `size` bytes. */
function attach(
  opened: Database,
  chats: SqliteChatRepository,
  rows: FamilyRows,
  posted: Message,
  names: readonly string[],
  size = 100,
): MessageFile[] {
  const files = names.map((name, position): MessageFile => ({
    id: storedFile(opened, rows, name, size),
    familyId: posted.familyId,
    messageId: posted.id,
    position,
    name,
    mediaType: "application/pdf",
    size,
    copies: null,
    createdAt: posted.createdAt,
  }));
  chats.addFiles(files);
  return files;
}

/** The member's read position at the message, moved at `at`. */
function positionAt(posted: Message, memberId: string, at = 5000): ReadPosition {
  return {
    familyId: posted.familyId,
    conversationId: posted.conversationId,
    memberId,
    messageId: posted.id,
    messageCreatedAt: posted.createdAt,
    updatedAt: new Date(at),
  };
}

/** The member's read positions, by conversation, straight from the table. */
function positionRows({ sqlite }: Database, memberId: string): string[] {
  return sqlite
    .prepare<[string], { conversation_id: string }>(
      "SELECT conversation_id FROM chat_read_positions WHERE member_id = ? ORDER BY conversation_id",
    )
    .all(memberId)
    .map((row) => row.conversation_id);
}

const EXTRA_TABLES = [
  "chat_message_mentions",
  "chat_message_reactions",
  "chat_message_pins",
  "chat_message_files",
];

function countOf({ sqlite }: Database, table: string, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0
  );
}

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

/** The module on the database, recording what it publishes. */
async function definitionOn(
  opened: Database,
  published: Published[] = [],
): Promise<ModuleDefinition> {
  const storage = await temporaryFileStorage(opened);
  onTestFinished(() => storage.close());
  return chatModule({
    database: opened,
    transactions: new Transactions(opened.sqlite),
    clock: new FakeClock(),
    liveEvents: { publish: (event, options) => published.push({ event, options }) },
    files: storage.files,
    uploads: new UploadClaims(new FakeClock()),
    media: unusedMedia,
    email: unusedEmail,
    notifications: {
      notify: async () => undefined,
      withdraw: () => undefined,
      markRead: () => undefined,
    },
    reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
    connections: { thatMayKnowWhoIsHome: () => [] },
    ...unusedWebhookPorts,
    timeZones: { family: () => "UTC", ofMember: () => "UTC" },
    audit: { record: () => undefined },
    instanceOrigin: "http://localhost:3000",
    mapsFolder: unusedMapsFolder,
    diskSpace: unusedDiskSpace,
    outgoingFetch: unusedOutgoingFetch,
    seals: unusedSeals,
    madeThrough: noMadeThrough,
    release: "0.0.0-test",
    logger: silentLogger,
    modules: { isOn: () => true },
    links: unusedLinks,
    familyPosts: unusedFamilyPosts,
    appPush: unusedAppPush,
    appSessions: unusedAppSessions,
    members: {
      find: () => undefined,
      list: () => [],
      parents: () => [],
      permissionFor: () => "edit",
    },
  });
}

describe("the chat's migration", () => {
  it.each([
    [
      "chat_conversations",
      [
        "chat_conversations_family_direct_key_idx",
        "chat_conversations_family_general_idx",
        "chat_conversations_family_kind_idx",
      ],
    ],
    ["chat_conversation_members", ["chat_conversation_members_family_member_idx"]],
    ["chat_messages", ["chat_messages_family_conversation_created_idx"]],
    [
      "chat_message_mentions",
      ["chat_message_mentions_family_member_idx", "chat_message_mentions_family_message_idx"],
    ],
    ["chat_message_reactions", ["chat_message_reactions_family_message_idx"]],
    ["chat_message_pins", ["chat_message_pins_family_conversation_pinned_idx"]],
    ["chat_read_positions", ["chat_read_positions_family_member_idx"]],
  ])("makes %s on an empty database, each index led by family_id", (table, expected) => {
    const { sqlite } = openDatabase();
    const indexes = sqlite
      .prepare<[string], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND name NOT LIKE 'sqlite_autoindex_%' ORDER BY name",
      )
      .all(table)
      .map((row) => row.name);
    expect(indexes).toEqual(expected);
    for (const name of indexes) {
      const first = sqlite
        .prepare<[], { name: string }>(
          `SELECT name FROM pragma_index_info('${name}') WHERE seqno = 0`,
        )
        .get();
      expect(first?.name, name).toBe("family_id");
    }
  });

  it("refuses a room with no name, and General or a direct message with one", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    expect(() => chats.addRoom({ ...room(rows, "family-room"), name: null })).toThrow(
      /CHECK constraint failed: chat_conversations_name_check/,
    );
    expect(() => chats.addRoom({ ...room(rows, "family-room"), name: "x".repeat(81) })).toThrow(
      /CHECK constraint failed: chat_conversations_name_check/,
    );
    expect(() => chats.openDirect({ ...direct(rows, rows.ann, rows.ben), name: "Us" })).toThrow(
      /CHECK constraint failed: chat_conversations_name_check/,
    );
  });
});

describe("the family's General", () => {
  it("is made once, by whichever call needs it first", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    // Two repositories on the database stand for two requests making it at once.
    const first = new SqliteChatRepository(opened.db);
    const second = new SqliteChatRepository(opened.db);

    const made = first.ensureGeneral(rows.familyId, randomUUID(), new Date(1000));
    const found = second.ensureGeneral(rows.familyId, randomUUID(), new Date(2000));

    expect(found).toEqual(made);
    expect(made).toMatchObject({ kind: "general", name: null, createdBy: null, memberIds: [] });
    expect(countOf(opened, "chat_conversations", rows.familyId)).toBe(1);
  });

  it("can't be inserted twice, even past the repository", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const insert = opened.sqlite.prepare(
      "INSERT INTO chat_conversations (id, family_id, kind, created_at, updated_at) VALUES (?, ?, 'general', 1, 1)",
    );
    insert.run(randomUUID(), rows.familyId);
    expect(() => insert.run(randomUUID(), rows.familyId)).toThrow(/UNIQUE constraint failed/);
  });
});

describe("a direct message", () => {
  it("is one a pair, whichever member starts it", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);

    const started = chats.openDirect(direct(rows, rows.ann, rows.ben));
    const answered = chats.openDirect(direct(rows, rows.ben, rows.ann));
    const other = chats.openDirect(direct(rows, rows.ann, rows.cat));

    expect(started.made).toBe(true);
    expect(answered).toEqual({ conversation: started.conversation, made: false });
    expect(started.conversation.memberIds).toEqual([rows.ann, rows.ben]);
    expect(other.made).toBe(true);
    expect(countOf(opened, "chat_conversations", rows.familyId)).toBe(2);
    expect(countOf(opened, "chat_conversation_members", rows.familyId)).toBe(4);
  });
});

describe("listing conversations", () => {
  it("gives General, family rooms, and only the private rooms and direct messages the member is in", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const general = chats.ensureGeneral(rows.familyId, randomUUID(), new Date(1));
    const family = room(rows, "family-room");
    const theirs = room(rows, "private-room", [rows.ann, rows.ben]);
    const ours = room(rows, "private-room", [rows.ann, rows.cat]);
    for (const each of [family, theirs, ours]) chats.addRoom(each);
    const dm = chats.openDirect(direct(rows, rows.ann, rows.cat)).conversation;
    chats.openDirect(direct(rows, rows.ann, rows.ben));

    const ids = chats.listSeenBy(rows.familyId, rows.cat).map((each) => each.id);
    expect(ids.toSorted()).toEqual([general.id, family.id, ours.id, dm.id].toSorted());
    expect(
      chats
        .listMembershipsOf(rows.familyId, rows.cat)
        .map((each) => each.id)
        .toSorted(),
    ).toEqual([ours.id, dm.id].toSorted());
  });

  it("adds members once, and takes one out", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const secret = room(rows, "private-room", [rows.ann, rows.ben]);
    chats.addRoom(secret);

    chats.addMembers(rows.familyId, secret.id, [rows.cat, rows.ben], rows.ann, new Date(2000));
    expect(chats.find(rows.familyId, secret.id)).toMatchObject({
      memberIds: [rows.ann, rows.ben, rows.cat],
      updatedAt: new Date(2000),
    });

    chats.removeMember(rows.familyId, secret.id, rows.ben, new Date(3000));
    expect(chats.find(rows.familyId, secret.id)?.memberIds).toEqual([rows.ann, rows.cat]);
  });
});

describe("messages", () => {
  it("page newest first, 50 at a time, from the cursor, the same time broken by id", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = Array.from({ length: 6 }, (_, index) =>
      message(family, rows.ann, 1000 + Math.floor(index / 2)),
    );
    for (const each of posted) chats.addMessage(each);
    const newestFirst = posted.toSorted(
      (left, right) =>
        right.createdAt.getTime() - left.createdAt.getTime() || right.id.localeCompare(left.id),
    );

    const first = chats.listMessages(rows.familyId, family.id, null, 4);
    expect(first).toEqual(newestFirst.slice(0, 4));
    const last = first.at(-1);
    if (last === undefined) throw new Error("The first page is empty");
    const second = chats.listMessages(
      rows.familyId,
      family.id,
      { createdAt: last.createdAt, id: last.id },
      4,
    );
    expect(second).toEqual(newestFirst.slice(4));
    expect(chats.find(rows.familyId, family.id)?.lastMessageAt).toEqual(new Date(1002));
  });

  it("are edited, and deleted with their text cleared", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = message(family, rows.ann, 1000, "Secret plan");
    chats.addMessage(posted);

    chats.editMessage(rows.familyId, posted.id, "Plan", new Date(2000));
    expect(chats.findMessage(rows.familyId, posted.id)).toMatchObject({
      text: "Plan",
      editedAt: new Date(2000),
    });

    chats.deleteMessages(rows.familyId, { messageIds: [posted.id] }, rows.ben, new Date(3000));
    expect(chats.findMessage(rows.familyId, posted.id)).toMatchObject({
      text: "",
      deletedAt: new Date(3000),
      deletedBy: rows.ben,
    });
    expect(
      opened.sqlite.prepare("SELECT text FROM chat_messages WHERE id = ?").get(posted.id),
    ).toEqual({ text: "" });
  });

  it("keep their link as posted, which a delete clears", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = { ...message(family, rows.ann, 1000, ""), link: noteLink };
    chats.addMessage(posted);
    chats.pin(rows.familyId, family.id, posted.id, rows.ann, new Date(1500));

    expect(chats.findMessage(rows.familyId, posted.id)?.link).toEqual(noteLink);
    expect(chats.listMessages(rows.familyId, family.id, null, 50)[0]?.link).toEqual(noteLink);
    expect(chats.listPinned(rows.familyId, family.id)[0]?.link).toEqual(noteLink);

    chats.deleteMessages(rows.familyId, { messageIds: [posted.id] }, rows.ann, new Date(2000));
    expect(chats.findMessage(rows.familyId, posted.id)?.link).toBeNull();
    expect(
      opened.sqlite
        .prepare("SELECT link_module, link_item_id FROM chat_messages WHERE id = ?")
        .get(posted.id),
    ).toEqual({ link_module: null, link_item_id: null });
  });

  it("read back with no link when posted before links, as the migration leaves them", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const id = randomUUID();
    opened.sqlite
      .prepare(
        "INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at) VALUES (?, ?, ?, ?, 'Before links', 1000)",
      )
      .run(id, rows.familyId, family.id, rows.ann);

    expect(chats.findMessage(rows.familyId, id)).toMatchObject({
      text: "Before links",
      link: null,
    });
  });

  it("can't keep text once deleted, past the repository too", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = message(family, rows.ann, 1000);
    chats.addMessage(posted);
    expect(() =>
      opened.sqlite
        .prepare("UPDATE chat_messages SET deleted_at = 1, deleted_by = ? WHERE id = ?")
        .run(rows.ann, posted.id),
    ).toThrow(/CHECK constraint failed: chat_messages_deleted_text_check/);
  });
});

describe("a conversation's last message", () => {
  it("is null while the conversation has no messages", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const general = chats.ensureGeneral(rows.familyId, randomUUID(), new Date(1));
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const dm = chats.openDirect(direct(rows, rows.ann, rows.ben)).conversation;

    expect(general.lastMessage).toBeNull();
    expect(dm.lastMessage).toBeNull();
    expect(chats.find(rows.familyId, family.id)?.lastMessage).toBeNull();
    expect(chats.listSeenBy(rows.familyId, rows.ann).map((each) => each.lastMessage)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("is the newest message, the same time broken by id, in every conversation of one list", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    const other = room(rows, "family-room");
    for (const each of [family, other]) chats.addRoom(each);
    const tied = [message(family, rows.ann, 2000, "One"), message(family, rows.ben, 2000, "Two")];
    for (const each of [message(family, rows.ann, 1000, "Old"), ...tied]) chats.addMessage(each);
    chats.addMessage(message(other, rows.cat, 1500, "Other"));
    const newest = tied.toSorted((left, right) => right.id.localeCompare(left.id))[0]!;

    const listed = new Map(
      chats.listSeenBy(rows.familyId, rows.ann).map((each) => [each.id, each.lastMessage]),
    );
    expect(listed.get(family.id)).toEqual({
      id: newest.id,
      authorId: newest.authorId,
      text: newest.text,
      fileCount: 0,
      link: null,
      createdAt: new Date(2000),
    });
    expect(listed.get(other.id)).toMatchObject({ authorId: rows.cat, text: "Other" });
  });

  it("falls back to the one before a deleted newest message, and is null once none is left", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    const lonely = room(rows, "family-room");
    for (const each of [family, lonely]) chats.addRoom(each);
    const before = message(family, rows.ann, 1000, "Before");
    const newest = message(family, rows.ben, 2000, "Newest");
    const only = message(lonely, rows.ann, 1000, "Only");
    for (const each of [before, newest, only]) chats.addMessage(each);

    chats.deleteMessages(rows.familyId, { messageIds: [newest.id] }, rows.ben, new Date(3000));
    chats.deleteMessages(rows.familyId, { messageIds: [only.id] }, rows.ann, new Date(3000));

    const found = chats.find(rows.familyId, family.id);
    expect(found?.lastMessage).toMatchObject({ id: before.id, text: "Before" });
    expect(found?.lastMessageAt).toEqual(new Date(2000));
    const emptied = chats.find(rows.familyId, lonely.id);
    expect(emptied?.lastMessage).toBeNull();
    expect(emptied?.lastMessageAt).toEqual(new Date(1000));
  });

  it("carries the first line only, cut to 140 characters with a mention kept whole", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const multiLine = room(rows, "family-room");
    const long = room(rows, "family-room");
    for (const each of [multiLine, long]) chats.addRoom(each);
    chats.addMessage(message(multiLine, rows.ann, 1000, "First line\r\nSecond line\nThird"));
    chats.addMessage(message(long, rows.ann, 1000, `${"x".repeat(120)}<@${rows.ben}> more`));

    expect(chats.find(rows.familyId, multiLine.id)?.lastMessage?.text).toBe("First line");
    expect(chats.find(rows.familyId, long.id)?.lastMessage?.text).toBe(
      `${"x".repeat(120)}<@${rows.ben}>`,
    );
  });

  it("carries empty text and how many files for a message of files alone", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = message(family, rows.ann, 1000, "");
    chats.addMessage(posted);
    attach(opened, chats, rows, posted, ["a.pdf", "b.pdf"]);

    expect(chats.find(rows.familyId, family.id)?.lastMessage).toEqual({
      id: posted.id,
      authorId: rows.ann,
      text: "",
      fileCount: 2,
      link: null,
      createdAt: new Date(1000),
    });
  });

  it("carries the link of a message that is a link alone", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = { ...message(family, rows.ann, 1000, ""), link: noteLink };
    chats.addMessage(posted);

    expect(chats.find(rows.familyId, family.id)?.lastMessage).toEqual({
      id: posted.id,
      authorId: rows.ann,
      text: "",
      fileCount: 0,
      link: noteLink,
      createdAt: new Date(1000),
    });
  });
});

describe("replies, mentions, reactions and pins", () => {
  it("keep a reply's message replied to, which a delete leaves in place", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const original = message(family, rows.ann, 1000, "Original");
    chats.addMessage(original);
    const reply = { ...message(family, rows.ben, 1001, "Reply"), replyToId: original.id };
    chats.addMessage(reply);

    expect(chats.findMessage(rows.familyId, reply.id)).toEqual(reply);
    expect(chats.detailsOf(rows.familyId, [original, reply]).repliedTo).toEqual([original]);
    chats.editMessage(rows.familyId, reply.id, "Edited", new Date(2000));
    chats.deleteMessages(rows.familyId, { messageIds: [original.id] }, rows.ann, new Date(3000));
    expect(chats.findMessage(rows.familyId, reply.id)?.replyToId).toBe(original.id);
    expect(chats.detailsOf(rows.familyId, [reply]).repliedTo).toEqual([
      { ...original, text: "", deletedAt: new Date(3000), deletedBy: rows.ann },
    ]);
  });

  it("refuse a reply to no message, past the repository too", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    expect(() =>
      chats.addMessage({ ...message(family, rows.ann, 1000), replyToId: randomUUID() }),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("rebuild a message's mentions each time, in the order first mentioned", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = message(family, rows.ann, 1000);
    chats.addMessage(posted);
    const mentionsOf = () =>
      chats.detailsOf(rows.familyId, [posted]).mentions.map((mention) => mention.memberId);

    chats.replaceMentions(rows.familyId, family.id, posted.id, [rows.cat, rows.ben]);
    expect(mentionsOf()).toEqual([rows.cat, rows.ben]);
    chats.replaceMentions(rows.familyId, family.id, posted.id, [rows.ben]);
    expect(mentionsOf()).toEqual([rows.ben]);
    chats.replaceMentions(rows.familyId, family.id, posted.id, []);
    expect(mentionsOf()).toEqual([]);
  });

  it("give each member's emoji once, several emoji a member, and take one off", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const posted = message(family, rows.ann, 1000);
    chats.addMessage(posted);
    const react = (memberId: string, emoji: string, at: number) =>
      chats.addReaction({
        familyId: rows.familyId,
        conversationId: family.id,
        messageId: posted.id,
        memberId,
        emoji,
        createdAt: new Date(at),
      });

    expect(react(rows.ben, "👍", 2000)).toBe(true);
    expect(react(rows.ben, "👍", 2001)).toBe(false);
    expect(react(rows.ben, "❤️", 2002)).toBe(true);
    expect(react(rows.cat, "👍", 2003)).toBe(true);
    expect(
      chats
        .detailsOf(rows.familyId, [posted])
        .reactions.map(({ memberId, emoji, createdAt }) => [memberId, emoji, createdAt.getTime()]),
    ).toEqual([
      [rows.ben, "👍", 2000],
      [rows.ben, "❤️", 2002],
      [rows.cat, "👍", 2003],
    ]);

    expect(chats.removeReaction(rows.familyId, posted.id, rows.ben, "👍")).toBe(true);
    expect(chats.removeReaction(rows.familyId, posted.id, rows.ben, "👍")).toBe(false);
    expect(countOf(opened, "chat_message_reactions", rows.familyId)).toBe(2);
  });

  it("pin a message once, list the latest pinned first, and count them on the conversation", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const first = message(family, rows.ann, 1000);
    const second = message(family, rows.ann, 1001);
    for (const each of [first, second]) chats.addMessage(each);

    expect(chats.pin(rows.familyId, family.id, first.id, rows.ben, new Date(2000))).toBe(true);
    expect(chats.pin(rows.familyId, family.id, first.id, rows.cat, new Date(2500))).toBe(false);
    expect(chats.pin(rows.familyId, family.id, second.id, rows.cat, new Date(3000))).toBe(true);

    expect(chats.listPinned(rows.familyId, family.id)).toEqual([second, first]);
    expect(chats.detailsOf(rows.familyId, [first]).pins).toEqual([
      { messageId: first.id, pinnedBy: rows.ben, pinnedAt: new Date(2000) },
    ]);
    expect(chats.find(rows.familyId, family.id)?.pinnedCount).toBe(2);
    expect(chats.listSeenBy(rows.familyId, rows.ann)).toEqual([
      expect.objectContaining({ id: family.id, pinnedCount: 2 }),
    ]);

    expect(chats.unpin(rows.familyId, first.id)).toBe(true);
    expect(chats.unpin(rows.familyId, first.id)).toBe(false);
    expect(chats.listPinned(rows.familyId, family.id)).toEqual([second]);
  });

  it("go with a message deleted, which answers whether it was pinned", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const pinned = message(family, rows.ann, 1000);
    const kept = message(family, rows.ann, 1001);
    const plain = message(family, rows.ann, 1002);
    for (const each of [pinned, kept, plain]) chats.addMessage(each);
    decorate(chats, rows, family, pinned);
    decorate(chats, rows, family, kept);

    expect(
      chats.deleteMessages(rows.familyId, { messageIds: [pinned.id] }, rows.ann, new Date(4000))
        .unpinnedIds,
    ).toEqual([pinned.id]);
    expect(
      chats.deleteMessages(rows.familyId, { messageIds: [plain.id] }, rows.ann, new Date(4000))
        .unpinnedIds,
    ).toEqual([]);

    const details = chats.detailsOf(rows.familyId, [pinned, kept]);
    expect(details.mentions.map((each) => each.messageId)).toEqual([kept.id, kept.id]);
    expect(details.reactions.map((each) => each.messageId)).toEqual([kept.id, kept.id]);
    expect(details.pins.map((each) => each.messageId)).toEqual([kept.id]);
  });
});

/** A message with a poll of two options, both voted for by Ben, in a room of its own. */
function votedPoll(chats: SqliteChatRepository, rows: FamilyRows, closed: boolean): Message {
  const family = room(rows, "family-room");
  chats.addRoom(family);
  const asked = message(family, rows.ann, 1000, "Which?");
  chats.addMessage(asked);
  const optionIds = [randomUUID(), randomUUID()];
  chats.addPoll(asked, {
    messageId: asked.id,
    kind: "text",
    several: true,
    options: optionIds.map((id) => ({ id, value: id, memberIds: [] })),
    closed: null,
  });
  chats.replaceVote({
    familyId: rows.familyId,
    conversationId: family.id,
    messageId: asked.id,
    memberId: rows.ben,
    optionIds,
    at: new Date(2000),
  });
  if (closed) chats.closePoll(rows.familyId, asked.id, rows.ann, new Date(3000));
  return asked;
}

describe("a poll", () => {
  const POLL_TABLES = ["chat_polls", "chat_poll_options", "chat_poll_votes"];

  it.each<[string, (chats: SqliteChatRepository, opened: Database, asked: Message) => void]>([
    [
      "the message",
      (chats, _opened, { id, familyId, authorId }) =>
        chats.deleteMessages(familyId, { messageIds: [id] }, authorId, new Date(4000)),
    ],
    [
      "the conversation",
      (chats, _opened, { familyId, conversationId }) =>
        chats.deleteConversation(familyId, conversationId),
    ],
    ["the family's chat", (_chats, opened, { familyId }) => deleteChatData(opened.db, familyId)],
  ])("goes with its options and votes when %s is deleted, and no other's", (_what, remove) => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const chats = new SqliteChatRepository(opened.db);
    const asked = votedPoll(chats, ours, true);
    votedPoll(chats, theirs, true);

    remove(chats, opened, asked);

    expect(POLL_TABLES.map((table) => countOf(opened, table, ours.familyId))).toEqual([0, 0, 0]);
    expect(POLL_TABLES.map((table) => countOf(opened, table, theirs.familyId))).toEqual([1, 2, 2]);
  });

  it("is among the messages notified of only once closed", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const closed = votedPoll(chats, rows, true);
    const open = votedPoll(chats, rows, false);
    const messageIds = [closed.id, open.id];

    expect(chats.listNotifiedMessageIds(rows.familyId, closed.conversationId)).toEqual([closed.id]);
    expect(chats.listNotifiedMessageIds(rows.familyId, open.conversationId)).toEqual([]);
    expect(
      chats.deleteMessages(rows.familyId, { messageIds }, rows.ann, new Date(4000)).notifiedIds,
    ).toEqual([closed.id]);
  });
});

describe("deleting a conversation", () => {
  it("deletes its messages and memberships with it, and nothing else", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const gone = room(rows, "private-room", [rows.ann, rows.ben]);
    const kept = room(rows, "private-room", [rows.ann, rows.cat]);
    chats.addRoom(gone);
    chats.addRoom(kept);
    const goneMessage = message(gone, rows.ann, 1000);
    chats.addMessage(goneMessage);
    // A reply in it goes with the message it answers.
    chats.addMessage({ ...message(gone, rows.ben, 1001), replyToId: goneMessage.id });
    decorate(chats, rows, gone, goneMessage);
    const keptMessage = message(kept, rows.ann, 1000);
    chats.addMessage(keptMessage);
    decorate(chats, rows, kept, keptMessage);

    chats.deleteConversation(rows.familyId, gone.id);

    expect(chats.find(rows.familyId, gone.id)).toBeUndefined();
    expect(chats.listMessages(rows.familyId, gone.id, null, 50)).toEqual([]);
    expect(chats.listMessages(rows.familyId, kept.id, null, 50)).toEqual([keptMessage]);
    expect(countOf(opened, "chat_conversation_members", rows.familyId)).toBe(2);
    expect(countOf(opened, "chat_message_mentions", rows.familyId)).toBe(2);
    expect(countOf(opened, "chat_message_reactions", rows.familyId)).toBe(2);
    expect(countOf(opened, "chat_message_pins", rows.familyId)).toBe(1);
  });
});

describe("files", () => {
  it("are kept in their order, with a page's details and those of the messages it quotes", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const holidays = room(rows, "family-room");
    chats.addRoom(holidays);
    const quoted = message(holidays, rows.ann, 1000, "");
    chats.addMessage(quoted);
    const quotedFiles = attach(opened, chats, rows, quoted, ["c.pdf", "a.pdf", "b.pdf"]);
    const reply = { ...message(holidays, rows.ben, 1001), replyToId: quoted.id };
    chats.addMessage(reply);
    const replyFiles = attach(opened, chats, rows, reply, ["z.pdf"]);
    const plain = message(holidays, rows.cat, 1002);
    chats.addMessage(plain);

    const details = chats.detailsOf(rows.familyId, [plain, reply]);

    expect(details.files.filter((file) => file.messageId === quoted.id)).toEqual(quotedFiles);
    expect(details.files.filter((file) => file.messageId === reply.id)).toEqual(replyFiles);
    expect(details.files.filter((file) => file.messageId === plain.id)).toEqual([]);
    expect(chats.fileIdsOfMessages(rows.familyId, { messageIds: [quoted.id] })).toEqual(
      expect.arrayContaining(quotedFiles.map((file) => file.id)),
    );
  });

  it("refuse two files in one place, past the repository too", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const holidays = room(rows, "family-room");
    chats.addRoom(holidays);
    const posted = message(holidays, rows.ann, 1000);
    chats.addMessage(posted);
    const [first] = attach(opened, chats, rows, posted, ["a.pdf"]);
    if (first === undefined) throw new Error("A file was attached");

    expect(() => chats.addFiles([{ ...first, id: storedFile(opened, rows, "b.pdf", 1) }])).toThrow(
      /UNIQUE constraint failed/,
    );
    expect(() =>
      chats.addFiles([{ ...first, id: storedFile(opened, rows, "c.pdf", 1), position: 10 }]),
    ).toThrow(/CHECK constraint failed/);
  });

  it("are found by id, and owned by the module, in their family alone", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const definition = await definitionOn(opened);
    const chats = new SqliteChatRepository(opened.db);
    const holidays = room(ours, "family-room");
    chats.addRoom(holidays);
    const posted = message(holidays, ours.ann, 1000);
    chats.addMessage(posted);
    const [file] = attach(opened, chats, ours, posted, ["a.pdf"]);
    if (file === undefined) throw new Error("A file was attached");
    const notAttached = storedFile(opened, ours, "avatar.png", 1);

    expect(chats.findFile(ours.familyId, file.id)).toEqual(file);
    expect(chats.findFile(theirs.familyId, file.id)).toBeUndefined();
    expect(definition.files?.owns({ tx: opened.db, familyId: ours.familyId }, file.id)).toBe(true);
    expect(definition.files?.owns({ tx: opened.db, familyId: theirs.familyId }, file.id)).toBe(
      false,
    );
    expect(definition.files?.owns({ tx: opened.db, familyId: ours.familyId }, notAttached)).toBe(
      false,
    );
  });

  it("go with a message deleted, whose file ids are read first", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const holidays = room(rows, "family-room");
    chats.addRoom(holidays);
    const gone = message(holidays, rows.ann, 1000);
    const kept = message(holidays, rows.ann, 1001);
    for (const each of [gone, kept]) chats.addMessage(each);
    const goneFiles = attach(opened, chats, rows, gone, ["a.pdf", "b.pdf"]);
    const keptFiles = attach(opened, chats, rows, kept, ["c.pdf"]);

    expect(chats.fileIdsOfMessages(rows.familyId, { messageIds: [gone.id] }).toSorted()).toEqual(
      goneFiles.map((file) => file.id).toSorted(),
    );
    chats.deleteMessages(rows.familyId, { messageIds: [gone.id] }, rows.ann, new Date(2000));

    expect(chats.fileIdsOfMessages(rows.familyId, { messageIds: [gone.id] })).toEqual([]);
    expect(chats.fileIdsOfMessages(rows.familyId, { messageIds: [kept.id] })).toEqual(
      keptFiles.map((file) => file.id),
    );
    expect(chats.fileIdsOfMessages(rows.familyId, { messageIds: [] })).toEqual([]);
  });

  it("go with a conversation deleted, and no other's", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const gone = room(rows, "private-room", [rows.ann, rows.ben]);
    const kept = room(rows, "family-room");
    for (const each of [gone, kept]) chats.addRoom(each);
    const goneMessages = [message(gone, rows.ann, 1000), message(gone, rows.ben, 1001)];
    for (const each of goneMessages) chats.addMessage(each);
    const goneFiles = goneMessages.flatMap((each) => attach(opened, chats, rows, each, ["a.pdf"]));
    const keptMessage = message(kept, rows.ann, 1000);
    chats.addMessage(keptMessage);
    const keptFiles = attach(opened, chats, rows, keptMessage, ["b.pdf"]);

    expect(chats.fileIdsOfMessages(rows.familyId, { conversationId: gone.id }).toSorted()).toEqual(
      goneFiles.map((file) => file.id).toSorted(),
    );
    chats.deleteConversation(rows.familyId, gone.id);

    expect(chats.fileIdsOfMessages(rows.familyId, { conversationId: gone.id })).toEqual([]);
    expect(chats.fileIdsOfMessages(rows.familyId, { wholeFamily: true })).toEqual(
      keptFiles.map((file) => file.id),
    );
  });

  it("count each author's files and bytes, a removed member's too", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const definition = await definitionOn(opened);
    const chats = new SqliteChatRepository(opened.db);
    const holidays = room(rows, "family-room");
    chats.addRoom(holidays);
    const anns = message(holidays, rows.ann, 1000);
    const bens = message(holidays, rows.ben, 1001);
    const annsDeleted = message(holidays, rows.ann, 1002);
    for (const each of [anns, bens, annsDeleted]) chats.addMessage(each);
    attach(opened, chats, rows, anns, ["a.pdf", "b.pdf"], 300);
    attach(opened, chats, rows, bens, ["c.pdf"], 50);
    attach(opened, chats, rows, annsDeleted, ["d.pdf"], 1000);
    chats.deleteMessages(rows.familyId, { messageIds: [annsDeleted.id] }, rows.ann, new Date(2000));
    opened.sqlite.prepare("UPDATE members SET removed_at = 3000 WHERE id = ?").run(rows.ben);

    const use = definition.files?.storageUse({ tx: opened.db, familyId: rows.familyId });

    expect(use?.toSorted((a, b) => b.bytes - a.bytes)).toEqual([
      { memberId: rows.ann, bytes: 600, fileCount: 2 },
      { memberId: rows.ben, bytes: 50, fileCount: 1 },
    ]);
  });
});

describe("a removed member", () => {
  it("leaves their private rooms, deleting one left empty, and stays in their direct messages", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const published: Published[] = [];
    const definition = await definitionOn(opened, published);
    const chats = new SqliteChatRepository(opened.db);
    const shared = room(rows, "private-room", [rows.ann, rows.ben]);
    const alone = room(rows, "private-room", [rows.ann]);
    const family = room(rows, "family-room");
    for (const each of [shared, alone, family]) chats.addRoom(each);
    const dm = chats.openDirect(direct(rows, rows.ben, rows.ann)).conversation;
    const aloneMessage = message(alone, rows.ann, 1000);
    chats.addMessage(aloneMessage);
    const aloneFiles = attach(opened, chats, rows, aloneMessage, ["alone.pdf"]);
    const sharedMessage = message(shared, rows.ann, 1000);
    chats.addMessage(sharedMessage);
    const sharedFiles = attach(opened, chats, rows, sharedMessage, ["shared.pdf"]);
    const theirs = message(family, rows.ann, 1000);
    chats.addMessage(theirs);
    // Ann reacts to, pins and is mentioned in Ben's message, which keeps all of it.
    const bens = message(family, rows.ben, 1001, `Hi <@${rows.ann}>`);
    chats.addMessage(bens);
    chats.replaceMentions(rows.familyId, family.id, bens.id, [rows.ann]);
    chats.addReaction({
      familyId: rows.familyId,
      conversationId: family.id,
      messageId: bens.id,
      memberId: rows.ann,
      emoji: "👍",
      createdAt: new Date(2000),
    });
    chats.pin(rows.familyId, family.id, bens.id, rows.ann, new Date(2000));

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ann }),
    );

    // Only the files of the room deleted as left empty; the messages kept keep theirs.
    expect(removed.filesToRemove).toEqual(aloneFiles.map((file) => file.id));
    expect(chats.detailsOf(rows.familyId, [sharedMessage]).files).toEqual(sharedFiles);
    expect(chats.find(rows.familyId, shared.id)?.memberIds).toEqual([rows.ben]);
    expect(chats.find(rows.familyId, alone.id)).toBeUndefined();
    expect(chats.listMessages(rows.familyId, alone.id, null, 50)).toEqual([]);
    expect(chats.find(rows.familyId, dm.id)?.memberIds).toEqual([rows.ben, rows.ann]);
    expect(chats.find(rows.familyId, family.id)?.createdBy).toBe(rows.ann);
    expect(chats.findMessage(rows.familyId, theirs.id)).toEqual(theirs);
    expect(chats.detailsOf(rows.familyId, [bens])).toMatchObject({
      mentions: [{ messageId: bens.id, memberId: rows.ann }],
      reactions: [{ memberId: rows.ann, emoji: "👍" }],
      pins: [{ messageId: bens.id, pinnedBy: rows.ann }],
    });
    // Nothing is told until the platform runs it after the commit.
    expect(published).toEqual([]);

    removed.afterCommit?.();

    const toBen = { audience: { kind: "members", memberIds: [rows.ben] } };
    expect(published).toHaveLength(2);
    expect(published).toEqual(
      expect.arrayContaining([
        {
          event: { type: conversationChangedEvent.type, conversationId: shared.id },
          options: toBen,
        },
        { event: { type: conversationChangedEvent.type, conversationId: dm.id }, options: toBen },
      ]),
    );
  });
});

describe("read positions", () => {
  it("are saved one a member and conversation, replaced on the next save, and listed", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    const other = room(rows, "family-room");
    for (const each of [family, other]) chats.addRoom(each);
    const first = message(family, rows.ann, 1000);
    const second = message(family, rows.ann, 1001);
    const elsewhere = message(other, rows.ann, 1000);
    for (const each of [first, second, elsewhere]) chats.addMessage(each);

    expect(chats.findReadPosition(rows.familyId, family.id, rows.ben)).toBeUndefined();
    expect(chats.listReadPositions(rows.familyId, family.id)).toEqual([]);

    chats.saveReadPosition(positionAt(first, rows.ben, 2000));
    chats.saveReadPosition(positionAt(first, rows.cat, 2001));
    chats.saveReadPosition(positionAt(elsewhere, rows.ben, 2002));
    expect(chats.findReadPosition(rows.familyId, family.id, rows.ben)).toEqual(
      positionAt(first, rows.ben, 2000),
    );

    // The repository replaces whatever it is given: only the domain keeps it moving forward.
    chats.saveReadPosition(positionAt(second, rows.ben, 3000));
    expect(chats.findReadPosition(rows.familyId, family.id, rows.ben)).toEqual(
      positionAt(second, rows.ben, 3000),
    );
    chats.saveReadPosition(positionAt(first, rows.ben, 4000));
    expect(chats.findReadPosition(rows.familyId, family.id, rows.ben)).toEqual(
      positionAt(first, rows.ben, 4000),
    );

    expect(
      chats
        .listReadPositions(rows.familyId, family.id)
        .toSorted((left, right) => left.memberId.localeCompare(right.memberId)),
    ).toEqual(
      [positionAt(first, rows.ben, 4000), positionAt(first, rows.cat, 2001)].toSorted(
        (left, right) => left.memberId.localeCompare(right.memberId),
      ),
    );
    expect(chats.listReadPositions(rows.familyId, other.id)).toEqual([
      positionAt(elsewhere, rows.ben, 2002),
    ]);
    expect(countOf(opened, "chat_read_positions", rows.familyId)).toBe(3);
  });

  it("count others' messages not deleted after where unread starts, the oldest first", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    const other = room(rows, "family-room");
    for (const each of [family, other]) chats.addRoom(each);
    const before = message(family, rows.ann, 1000);
    const own = message(family, rows.ben, 1001);
    const deleted = message(family, rows.ann, 1002);
    const unreadOld = message(family, rows.cat, 1003);
    const unreadNew = message(family, rows.ann, 1004);
    for (const each of [before, own, deleted, unreadOld, unreadNew]) chats.addMessage(each);
    chats.deleteMessages(rows.familyId, { messageIds: [deleted.id] }, rows.ann, new Date(2000));
    chats.addMessage(message(other, rows.ann, 1005));

    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, {
        createdAt: before.createdAt,
        id: before.id,
      }),
    ).toEqual({ unreadCount: 2, firstUnreadMessageId: unreadOld.id });
    // With no position, a message posted at the very moment unread starts is read.
    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, { createdAt: new Date(1003), id: null }),
    ).toEqual({ unreadCount: 1, firstUnreadMessageId: unreadNew.id });
    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, { createdAt: new Date(0), id: null }),
    ).toEqual({ unreadCount: 3, firstUnreadMessageId: before.id });
    // Ann's own messages are never unread for her.
    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ann, { createdAt: new Date(0), id: null }),
    ).toEqual({ unreadCount: 2, firstUnreadMessageId: own.id });
    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, {
        createdAt: unreadNew.createdAt,
        id: unreadNew.id,
      }),
    ).toEqual({ unreadCount: 0, firstUnreadMessageId: null });
  });

  it("break a tie in the same millisecond by id", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const [low, middle, high] = Array.from({ length: 3 }, () =>
      message(family, rows.ann, 1000),
    ).toSorted((left, right) => left.id.localeCompare(right.id));
    if (low === undefined || middle === undefined || high === undefined) {
      throw new Error("Three messages were made");
    }
    for (const each of [high, low, middle]) chats.addMessage(each);

    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, {
        createdAt: middle.createdAt,
        id: middle.id,
      }),
    ).toEqual({ unreadCount: 1, firstUnreadMessageId: high.id });
    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, { createdAt: low.createdAt, id: low.id }),
    ).toEqual({ unreadCount: 2, firstUnreadMessageId: middle.id });
    expect(
      chats.unreadOf(rows.familyId, family.id, rows.ben, { createdAt: new Date(999), id: null }),
    ).toEqual({ unreadCount: 3, firstUnreadMessageId: low.id });
  });

  it("answer when a member was added to a private room or direct message, and nothing for others", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const secret = room(rows, "private-room", [rows.ann], 1000);
    const family = room(rows, "family-room");
    for (const each of [secret, family]) chats.addRoom(each);
    const dm = chats.openDirect(direct(rows, rows.ann, rows.ben)).conversation;
    chats.addMembers(rows.familyId, secret.id, [rows.ben], rows.ann, new Date(2000));

    expect(chats.addedAtOf(rows.familyId, secret.id, rows.ann)).toEqual(new Date(1000));
    expect(chats.addedAtOf(rows.familyId, secret.id, rows.ben)).toEqual(new Date(2000));
    expect(chats.addedAtOf(rows.familyId, secret.id, rows.cat)).toBeUndefined();
    expect(chats.addedAtOf(rows.familyId, dm.id, rows.ben)).toEqual(new Date(1000));
    expect(chats.addedAtOf(rows.familyId, family.id, rows.ann)).toBeUndefined();
  });

  it("list the messages mentioning someone, or one member, up to a message", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const family = room(rows, "family-room");
    const other = room(rows, "family-room");
    for (const each of [family, other]) chats.addRoom(each);
    const toBoth = message(family, rows.ann, 1000);
    const toCat = message(family, rows.ann, 1001);
    const plain = message(family, rows.ann, 1002);
    const toBenLater = message(family, rows.ann, 1003);
    const elsewhere = message(other, rows.ann, 1000);
    for (const each of [toBoth, toCat, plain, toBenLater, elsewhere]) chats.addMessage(each);
    chats.replaceMentions(rows.familyId, family.id, toBoth.id, [rows.ben, rows.cat]);
    chats.replaceMentions(rows.familyId, family.id, toCat.id, [rows.cat]);
    chats.replaceMentions(rows.familyId, family.id, toBenLater.id, [rows.ben]);
    chats.replaceMentions(rows.familyId, other.id, elsewhere.id, [rows.ben]);

    expect(chats.listNotifiedMessageIds(rows.familyId, family.id).toSorted()).toEqual(
      [toBoth.id, toCat.id, toBenLater.id].toSorted(),
    );
    expect(
      chats.listNotifiedMessageIds(rows.familyId, family.id, { memberId: rows.ben }).toSorted(),
    ).toEqual([toBoth.id, toBenLater.id].toSorted());
    expect(
      chats.listNotifiedMessageIds(rows.familyId, family.id, { memberId: rows.ben, upTo: plain }),
    ).toEqual([toBoth.id]);
    expect(
      chats.listNotifiedMessageIds(rows.familyId, family.id, { upTo: toCat }).toSorted(),
    ).toEqual([toBoth.id, toCat.id].toSorted());
    expect(chats.listNotifiedMessageIds(rows.familyId, family.id, { memberId: rows.ann })).toEqual(
      [],
    );
  });

  it("go with the conversation deleted, and no other's", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const gone = room(rows, "private-room", [rows.ann, rows.ben]);
    const kept = room(rows, "private-room", [rows.ann, rows.ben]);
    for (const each of [gone, kept]) chats.addRoom(each);
    const goneMessage = message(gone, rows.ann, 1000);
    const keptMessage = message(kept, rows.ann, 1000);
    for (const each of [goneMessage, keptMessage]) chats.addMessage(each);
    for (const memberId of [rows.ann, rows.ben]) {
      chats.saveReadPosition(positionAt(goneMessage, memberId));
      chats.saveReadPosition(positionAt(keptMessage, memberId));
    }

    chats.deleteConversation(rows.familyId, gone.id);

    expect(chats.listReadPositions(rows.familyId, gone.id)).toEqual([]);
    expect(chats.listReadPositions(rows.familyId, kept.id)).toHaveLength(2);
  });

  it("go with the member leaving the private room, and only theirs there", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const secret = room(rows, "private-room", [rows.ann, rows.ben]);
    const family = room(rows, "family-room");
    for (const each of [secret, family]) chats.addRoom(each);
    const inSecret = message(secret, rows.ann, 1000);
    const inFamily = message(family, rows.ann, 1000);
    for (const each of [inSecret, inFamily]) chats.addMessage(each);
    chats.saveReadPosition(positionAt(inSecret, rows.ann));
    chats.saveReadPosition(positionAt(inSecret, rows.ben));
    chats.saveReadPosition(positionAt(inFamily, rows.ben));

    chats.removeMember(rows.familyId, secret.id, rows.ben, new Date(2000));

    expect(chats.findReadPosition(rows.familyId, secret.id, rows.ben)).toBeUndefined();
    expect(chats.findReadPosition(rows.familyId, secret.id, rows.ann)).toBeDefined();
    expect(chats.findReadPosition(rows.familyId, family.id, rows.ben)).toBeDefined();
  });

  it("are all deleted for a member, answering the conversations they were in", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const general = chats.ensureGeneral(rows.familyId, randomUUID(), new Date(1));
    const family = room(rows, "family-room");
    chats.addRoom(family);
    const inGeneral = message(general, rows.ann, 1000);
    const inFamily = message(family, rows.ann, 1000);
    for (const each of [inGeneral, inFamily]) chats.addMessage(each);
    chats.saveReadPosition(positionAt(inGeneral, rows.ben));
    chats.saveReadPosition(positionAt(inFamily, rows.ben));
    chats.saveReadPosition(positionAt(inGeneral, rows.cat));

    expect(chats.deleteReadPositionsOf(rows.familyId, rows.ben).toSorted()).toEqual(
      [general.id, family.id].toSorted(),
    );
    expect(positionRows(opened, rows.ben)).toEqual([]);
    expect(positionRows(opened, rows.cat)).toEqual([general.id]);
    expect(chats.deleteReadPositionsOf(rows.familyId, rows.ben)).toEqual([]);
  });

  it("go with a removed member, telling General's and family rooms' audience, after the commit", async () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const published: Published[] = [];
    const definition = await definitionOn(opened, published);
    const chats = new SqliteChatRepository(opened.db);
    const general = chats.ensureGeneral(rows.familyId, randomUUID(), new Date(1));
    const family = room(rows, "family-room");
    const unread = room(rows, "family-room");
    const shared = room(rows, "private-room", [rows.ann, rows.ben]);
    for (const each of [family, unread, shared]) chats.addRoom(each);
    const inGeneral = message(general, rows.ben, 1000);
    const inFamily = message(family, rows.ben, 1000);
    const inShared = message(shared, rows.ben, 1000);
    for (const each of [inGeneral, inFamily, inShared]) chats.addMessage(each);
    chats.addMessage(message(unread, rows.ben, 1000));
    for (const each of [inGeneral, inFamily, inShared]) {
      chats.saveReadPosition(positionAt(each, rows.ann));
    }
    chats.saveReadPosition(positionAt(inGeneral, rows.ben));

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ann }),
    );

    expect(positionRows(opened, rows.ann)).toEqual([]);
    expect(positionRows(opened, rows.ben)).toEqual([general.id]);
    expect(published).toEqual([]);

    removed.afterCommit?.();

    const readChanged = published.filter(
      (each) => each.event.type === readPositionChangedEvent.type,
    );
    expect(readChanged).toHaveLength(2);
    expect(readChanged).toEqual(
      expect.arrayContaining(
        [general.id, family.id].map((conversationId) => ({
          event: { type: readPositionChangedEvent.type, conversationId, memberId: rows.ann },
          options: { audience: { kind: "module" } },
        })),
      ),
    );
    // The private room's members hear it changed instead.
    expect(published).toContainEqual({
      event: { type: conversationChangedEvent.type, conversationId: shared.id },
      options: { audience: { kind: "members", memberIds: [rows.ben] } },
    });
  });
});

describe("deleting the module's data", () => {
  it("deletes every chat row of the family, and none of another's", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const definition = await definitionOn(opened);
    const chats = new SqliteChatRepository(opened.db);
    const attached = new Map<string, string[]>();
    for (const rows of [ours, theirs]) {
      chats.ensureGeneral(rows.familyId, randomUUID(), new Date(1));
      const secret = room(rows, "private-room", [rows.ann, rows.ben]);
      chats.addRoom(secret);
      const posted = message(secret, rows.ann, 1000);
      chats.addMessage(posted);
      chats.addMessage({ ...message(secret, rows.ben, 1001), replyToId: posted.id });
      decorate(chats, rows, secret, posted);
      attached.set(
        rows.familyId,
        attach(opened, chats, rows, posted, ["a.pdf", "b.pdf"]).map((file) => file.id),
      );
      chats.saveReadPosition(positionAt(posted, rows.ben));
      chats.openDirect(direct(rows, rows.ann, rows.cat));
    }

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    // Every file of the family, for the platform to delete in the same transaction.
    expect(removed.filesToRemove.toSorted()).toEqual(attached.get(ours.familyId)?.toSorted());
    for (const table of [
      "chat_conversations",
      "chat_conversation_members",
      "chat_messages",
      "chat_read_positions",
      ...EXTRA_TABLES,
    ]) {
      expect(countOf(opened, table, ours.familyId), table).toBe(0);
      expect(countOf(opened, table, theirs.familyId), table).toBeGreaterThan(0);
    }
  });
});

describe("another family's chat", () => {
  it("is never found, listed or changed by id", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const chats = new SqliteChatRepository(opened.db);
    const theirGeneral = chats.ensureGeneral(theirs.familyId, randomUUID(), new Date(1));
    const theirRoom = room(theirs, "private-room", [theirs.ann, theirs.ben]);
    chats.addRoom(theirRoom);
    const theirMessage = message(theirRoom, theirs.ann, 1000);
    chats.addMessage(theirMessage);
    const [theirFile] = attach(opened, chats, theirs, theirMessage, ["theirs.pdf"]);

    const ourGeneral = chats.ensureGeneral(ours.familyId, randomUUID(), new Date(1));
    expect(ourGeneral.id).not.toBe(theirGeneral.id);
    expect(chats.listSeenBy(ours.familyId, theirs.ann).map((each) => each.id)).toEqual([
      ourGeneral.id,
    ]);
    expect(chats.find(ours.familyId, theirRoom.id)).toBeUndefined();
    expect(chats.findMessage(ours.familyId, theirMessage.id)).toBeUndefined();
    expect(chats.listMessages(ours.familyId, theirRoom.id, null, 50)).toEqual([]);
    expect(chats.findFile(ours.familyId, theirFile?.id ?? "")).toBeUndefined();
    expect(chats.fileIdsOfMessages(ours.familyId, { messageIds: [theirMessage.id] })).toEqual([]);
    expect(chats.fileIdsOfMessages(ours.familyId, { conversationId: theirRoom.id })).toEqual([]);
    expect(chats.storageUse(ours.familyId)).toEqual([]);

    chats.rename(ours.familyId, theirRoom.id, "Mine", new Date(2));
    chats.editMessage(ours.familyId, theirMessage.id, "Changed", new Date(2));
    chats.deleteMessages(ours.familyId, { messageIds: [theirMessage.id] }, ours.ann, new Date(2));
    chats.removeMember(ours.familyId, theirRoom.id, theirs.ann, new Date(2));
    decorate(chats, theirs, theirRoom, theirMessage);
    expect(chats.detailsOf(ours.familyId, [theirMessage])).toEqual({
      mentions: [],
      reactions: [],
      pins: [],
      polls: [],
      repliedTo: [],
      files: [],
    });
    expect(chats.listPinned(ours.familyId, theirRoom.id)).toEqual([]);
    expect(chats.removeReaction(ours.familyId, theirMessage.id, theirs.ben, "👍")).toBe(false);
    expect(chats.unpin(ours.familyId, theirMessage.id)).toBe(false);
    chats.replaceMentions(ours.familyId, theirRoom.id, theirMessage.id, []);
    chats.deleteConversation(ours.familyId, theirRoom.id);

    expect(chats.find(theirs.familyId, theirRoom.id)).toEqual({
      ...theirRoom,
      lastMessageAt: theirMessage.createdAt,
      lastMessage: {
        id: theirMessage.id,
        authorId: theirs.ann,
        text: "Hi",
        fileCount: 1,
        link: null,
        createdAt: theirMessage.createdAt,
      },
      pinnedCount: 1,
    });
    for (const table of EXTRA_TABLES) {
      expect(countOf(opened, table, theirs.familyId), table).toBeGreaterThan(0);
    }
    expect(chats.findMessage(theirs.familyId, theirMessage.id)).toEqual(theirMessage);
  });

  it("never gives or deletes their read positions, unread messages or mentions", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const chats = new SqliteChatRepository(opened.db);
    const theirRoom = room(theirs, "private-room", [theirs.ann, theirs.ben]);
    chats.addRoom(theirRoom);
    const read = message(theirRoom, theirs.ann, 1000);
    const unread = message(theirRoom, theirs.ann, 1001);
    for (const each of [read, unread]) chats.addMessage(each);
    chats.replaceMentions(theirs.familyId, theirRoom.id, unread.id, [theirs.ben]);
    chats.saveReadPosition(positionAt(read, theirs.ben));
    const fromStart = { createdAt: new Date(0), id: null };

    expect(chats.findReadPosition(ours.familyId, theirRoom.id, theirs.ben)).toBeUndefined();
    expect(chats.listReadPositions(ours.familyId, theirRoom.id)).toEqual([]);
    expect(chats.unreadOf(ours.familyId, theirRoom.id, theirs.ben, fromStart)).toEqual({
      unreadCount: 0,
      firstUnreadMessageId: null,
    });
    expect(chats.addedAtOf(ours.familyId, theirRoom.id, theirs.ben)).toBeUndefined();
    expect(chats.listNotifiedMessageIds(ours.familyId, theirRoom.id)).toEqual([]);
    expect(chats.deleteReadPositionsOf(ours.familyId, theirs.ben)).toEqual([]);
    chats.removeMember(ours.familyId, theirRoom.id, theirs.ben, new Date(2000));
    chats.deleteConversation(ours.familyId, theirRoom.id);

    expect(chats.listReadPositions(theirs.familyId, theirRoom.id)).toEqual([
      positionAt(read, theirs.ben),
    ]);
    expect(chats.unreadOf(theirs.familyId, theirRoom.id, theirs.ben, fromStart)).toEqual({
      unreadCount: 2,
      firstUnreadMessageId: read.id,
    });
    expect(chats.listNotifiedMessageIds(theirs.familyId, theirRoom.id)).toEqual([unread.id]);
    // A member's own family is found by their id, never another's.
    expect(chats.findForMember(theirs.ben, theirRoom.id)?.id).toBe(theirRoom.id);
    expect(chats.findForMember(ours.ben, theirRoom.id)).toBeUndefined();
    expect(chats.findMessageForMember(theirs.ben, unread.id)?.id).toBe(unread.id);
    expect(chats.findMessageForMember(ours.ben, unread.id)).toBeUndefined();
    expect(chats.findForMember(randomUUID(), theirRoom.id)).toBeUndefined();
  });
});
