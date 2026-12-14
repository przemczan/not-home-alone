import { randomUUID } from "node:crypto";
import { conversationChangedEvent } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import type { Conversation } from "../../domain/conversation.ts";
import type { Message } from "../../domain/message.ts";
import { chatModule } from "../../index.ts";
import { SqliteChatRepository } from "./sqlite-chat-repository.ts";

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
    memberIds,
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
    memberIds: [from, to],
  };
}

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
  };
}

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
    clock: new FakeClock(),
    liveEvents: { publish: (event, options) => published.push({ event, options }) },
    files: storage.files,
    notifications: { notify: async () => undefined, withdraw: () => undefined },
    reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
    timeZones: { family: () => "UTC", ofMember: () => "UTC" },
    instanceOrigin: "http://localhost:3000",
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

    chats.deleteMessage(rows.familyId, posted.id, rows.ben, new Date(3000));
    expect(chats.findMessage(rows.familyId, posted.id)).toMatchObject({
      text: "",
      deletedAt: new Date(3000),
      deletedBy: rows.ben,
    });
    expect(
      opened.sqlite.prepare("SELECT text FROM chat_messages WHERE id = ?").get(posted.id),
    ).toEqual({ text: "" });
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

describe("deleting a conversation", () => {
  it("deletes its messages and memberships with it, and nothing else", () => {
    const opened = openDatabase();
    const rows = familyWithMembers(opened, "ours");
    const chats = new SqliteChatRepository(opened.db);
    const gone = room(rows, "private-room", [rows.ann, rows.ben]);
    const kept = room(rows, "private-room", [rows.ann, rows.cat]);
    chats.addRoom(gone);
    chats.addRoom(kept);
    chats.addMessage(message(gone, rows.ann, 1000));
    const keptMessage = message(kept, rows.ann, 1000);
    chats.addMessage(keptMessage);

    chats.deleteConversation(rows.familyId, gone.id);

    expect(chats.find(rows.familyId, gone.id)).toBeUndefined();
    expect(chats.listMessages(rows.familyId, gone.id, null, 50)).toEqual([]);
    expect(chats.listMessages(rows.familyId, kept.id, null, 50)).toEqual([keptMessage]);
    expect(countOf(opened, "chat_conversation_members", rows.familyId)).toBe(2);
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
    chats.addMessage(message(alone, rows.ann, 1000));
    const theirs = message(family, rows.ann, 1000);
    chats.addMessage(theirs);

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: rows.familyId, memberId: rows.ann }),
    );

    expect(removed.filesToRemove).toEqual([]);
    expect(chats.find(rows.familyId, shared.id)?.memberIds).toEqual([rows.ben]);
    expect(chats.find(rows.familyId, alone.id)).toBeUndefined();
    expect(chats.listMessages(rows.familyId, alone.id, null, 50)).toEqual([]);
    expect(chats.find(rows.familyId, dm.id)?.memberIds).toEqual([rows.ben, rows.ann]);
    expect(chats.find(rows.familyId, family.id)?.createdBy).toBe(rows.ann);
    expect(chats.findMessage(rows.familyId, theirs.id)).toEqual(theirs);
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

describe("deleting the module's data", () => {
  it("deletes every chat row of the family, and none of another's", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const definition = await definitionOn(opened);
    const chats = new SqliteChatRepository(opened.db);
    for (const rows of [ours, theirs]) {
      chats.ensureGeneral(rows.familyId, randomUUID(), new Date(1));
      const secret = room(rows, "private-room", [rows.ann, rows.ben]);
      chats.addRoom(secret);
      chats.addMessage(message(secret, rows.ann, 1000));
      chats.openDirect(direct(rows, rows.ann, rows.cat));
    }

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    for (const table of ["chat_conversations", "chat_conversation_members", "chat_messages"]) {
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

    const ourGeneral = chats.ensureGeneral(ours.familyId, randomUUID(), new Date(1));
    expect(ourGeneral.id).not.toBe(theirGeneral.id);
    expect(chats.listSeenBy(ours.familyId, theirs.ann).map((each) => each.id)).toEqual([
      ourGeneral.id,
    ]);
    expect(chats.find(ours.familyId, theirRoom.id)).toBeUndefined();
    expect(chats.findMessage(ours.familyId, theirMessage.id)).toBeUndefined();
    expect(chats.listMessages(ours.familyId, theirRoom.id, null, 50)).toEqual([]);

    chats.rename(ours.familyId, theirRoom.id, "Mine", new Date(2));
    chats.editMessage(ours.familyId, theirMessage.id, "Changed", new Date(2));
    chats.deleteMessage(ours.familyId, theirMessage.id, ours.ann, new Date(2));
    chats.removeMember(ours.familyId, theirRoom.id, theirs.ann, new Date(2));
    chats.deleteConversation(ours.familyId, theirRoom.id);

    expect(chats.find(theirs.familyId, theirRoom.id)).toEqual({
      ...theirRoom,
      lastMessageAt: theirMessage.createdAt,
    });
    expect(chats.findMessage(theirs.familyId, theirMessage.id)).toEqual(theirMessage);
  });
});
