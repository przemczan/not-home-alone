import { describe, expect, it } from "vitest";
import type { ConversationKind } from "./conversation.ts";
import {
  conversationCan,
  mayClosePoll,
  mayDeleteMessage,
  mayEditMessage,
  mayPin,
  mayReact,
  mayReply,
  maySee,
  mayType,
  mayVote,
  messageCan,
  pollCan,
  type ChatActor,
  type ChatPermission,
  type RuledConversation,
} from "./conversation-rules.ts";

const ME = "me";
const OTHER = "other";
const THIRD = "third";

type Who = "child" | "parent" | "admin";

function actor(who: Who, permission: ChatPermission = "edit"): ChatActor {
  return {
    memberId: ME,
    role: who === "child" ? "child" : "parent",
    isAdmin: who === "admin",
    permission,
  };
}

/**
 * A conversation of the kind, made by the actor or another member, with the actor in it or not:
 * General has no maker, and General and family rooms no members.
 */
function conversation(
  kind: ConversationKind,
  { creator, member, closed = false }: { creator: boolean; member: boolean; closed?: boolean },
): RuledConversation {
  const familyWide = kind === "general" || kind === "family-room";
  return {
    kind,
    createdBy: kind === "general" ? null : creator ? ME : OTHER,
    memberIds: familyWide ? [] : member ? [ME, OTHER] : [OTHER, THIRD],
    closed,
  };
}

// see, post, rename, delete, addMembers, leave
type Expected = [boolean, boolean, boolean, boolean, boolean, boolean];
const NOTHING: Expected = [false, false, false, false, false, false];

describe("who may do what with a conversation, with edit", () => {
  it.each<[ConversationKind, Who, boolean, boolean, Expected]>([
    // kind, who, creator, member, [see, post, rename, delete, addMembers, leave]
    ["general", "child", false, false, [true, true, false, false, false, false]],
    ["general", "parent", false, false, [true, true, false, false, false, false]],
    ["general", "admin", false, false, [true, true, false, false, false, false]],
    ["family-room", "child", true, false, [true, true, true, true, false, false]],
    ["family-room", "child", false, false, [true, true, true, false, false, false]],
    ["family-room", "parent", false, false, [true, true, true, true, false, false]],
    ["family-room", "admin", false, false, [true, true, true, true, false, false]],
    ["private-room", "child", true, true, [true, true, true, true, true, true]],
    ["private-room", "child", false, true, [true, true, false, false, true, true]],
    ["private-room", "parent", false, true, [true, true, false, false, true, true]],
    ["private-room", "admin", false, true, [true, true, false, false, true, true]],
    // Its creator who left, and a Parent or an admin outside it, see nothing of it.
    ["private-room", "child", true, false, NOTHING],
    ["private-room", "parent", false, false, NOTHING],
    ["private-room", "admin", false, false, NOTHING],
    ["direct", "child", true, true, [true, true, false, false, false, false]],
    ["direct", "child", false, true, [true, true, false, false, false, false]],
    ["direct", "parent", false, true, [true, true, false, false, false, false]],
    ["direct", "parent", false, false, NOTHING],
    ["direct", "admin", false, false, NOTHING],
  ])("%s, a %s, creator %s, member %s", (kind, who, creator, member, expected) => {
    const ruled = conversation(kind, { creator, member });
    const can = conversationCan(actor(who), ruled);
    expect([
      maySee(actor(who), ruled),
      can.post,
      can.rename,
      can.delete,
      can.addMembers,
      can.leave,
    ]).toEqual(expected);
  });
});

describe("who may do what with a conversation, by permission", () => {
  it.each<[ConversationKind, ChatPermission, Expected]>([
    ["general", "view", [true, false, false, false, false, false]],
    ["family-room", "view", [true, false, false, false, false, false]],
    ["private-room", "view", [true, false, false, false, false, false]],
    ["direct", "view", [true, false, false, false, false, false]],
    ["general", "none", NOTHING],
    ["family-room", "none", NOTHING],
    ["private-room", "none", NOTHING],
    ["direct", "none", NOTHING],
  ])("%s, by its creator and member with %s", (kind, permission, expected) => {
    const ruled = conversation(kind, { creator: true, member: true });
    const parent = actor("admin", permission);
    const can = conversationCan(parent, ruled);
    expect([
      maySee(parent, ruled),
      can.post,
      can.rename,
      can.delete,
      can.addMembers,
      can.leave,
    ]).toEqual(expected);
  });
});

describe("a closed direct message", () => {
  it.each<Who>(["child", "parent", "admin"])("is seen but takes no post from a %s", (who) => {
    const ruled = conversation("direct", { creator: true, member: true, closed: true });
    expect(maySee(actor(who), ruled)).toBe(true);
    expect(conversationCan(actor(who), ruled)).toEqual({
      post: false,
      rename: false,
      delete: false,
      addMembers: false,
      leave: false,
    });
  });
});

describe("who may edit and delete a message", () => {
  it.each<
    [
      ConversationKind,
      Who,
      {
        author: boolean;
        deleted?: boolean;
        member?: boolean;
        closed?: boolean;
        permission?: ChatPermission;
      },
      [edit: boolean, deleteIt: boolean, canEdit: boolean, canDelete: boolean],
    ]
  >([
    ["general", "child", { author: true }, [true, true, true, true]],
    ["general", "child", { author: false }, [false, false, false, false]],
    ["general", "parent", { author: false }, [false, true, false, true]],
    ["general", "admin", { author: false }, [false, true, false, true]],
    ["family-room", "child", { author: false }, [false, false, false, false]],
    ["family-room", "parent", { author: false }, [false, true, false, true]],
    ["family-room", "admin", { author: false }, [false, true, false, true]],
    ["private-room", "child", { author: true }, [true, true, true, true]],
    // A Parent or an admin deletes no other member's message in a private room or direct message.
    ["private-room", "parent", { author: false }, [false, false, false, false]],
    ["private-room", "admin", { author: false }, [false, false, false, false]],
    ["direct", "parent", { author: false }, [false, false, false, false]],
    ["direct", "child", { author: true }, [true, true, true, true]],
    // Their own message in a closed direct message stays theirs to edit and delete.
    ["direct", "child", { author: true, closed: true }, [true, true, true, true]],
    // A deleted message is never edited; deleting it again is allowed but shows no flag.
    ["general", "child", { author: true, deleted: true }, [false, true, false, false]],
    ["general", "parent", { author: false, deleted: true }, [false, true, false, false]],
    // Their own message in a private room they left is out of their reach.
    ["private-room", "child", { author: true, member: false }, [false, false, false, false]],
    ["general", "child", { author: true, permission: "view" }, [false, false, false, false]],
    ["general", "child", { author: true, permission: "none" }, [false, false, false, false]],
  ])("%s, a %s, %o", (kind, who, details, expected) => {
    const caller = actor(who, details.permission ?? "edit");
    const ruled = conversation(kind, {
      creator: false,
      member: details.member ?? true,
      closed: details.closed ?? false,
    });
    const message = {
      authorId: details.author ? ME : OTHER,
      deletedAt: details.deleted === true ? new Date(1) : null,
      poll: null,
    };
    const can = messageCan(caller, ruled, message);
    expect([
      mayEditMessage(caller, ruled, message),
      mayDeleteMessage(caller, ruled, message),
      can.edit,
      can.delete,
    ]).toEqual(expected);
  });
});

describe("who may reply to, react to and pin a message, and type", () => {
  it.each<
    [
      ConversationKind,
      Who,
      {
        member?: boolean;
        closed?: boolean;
        deleted?: boolean;
        permission?: ChatPermission;
      },
      [onMessage: boolean, type: boolean],
    ]
  >([
    ["general", "child", {}, [true, true]],
    ["general", "parent", {}, [true, true]],
    ["general", "admin", {}, [true, true]],
    ["family-room", "child", {}, [true, true]],
    ["private-room", "child", {}, [true, true]],
    ["private-room", "admin", {}, [true, true]],
    ["direct", "child", {}, [true, true]],
    // Outside a private room or direct message, a Parent or an admin as much as a Child.
    ["private-room", "child", { member: false }, [false, false]],
    ["private-room", "parent", { member: false }, [false, false]],
    ["private-room", "admin", { member: false }, [false, false]],
    ["direct", "parent", { member: false }, [false, false]],
    ["direct", "admin", { member: false }, [false, false]],
    // A closed direct message takes none of it.
    ["direct", "child", { closed: true }, [false, false]],
    ["direct", "admin", { closed: true }, [false, false]],
    // A deleted message takes none of it; typing doesn't name one.
    ["general", "child", { deleted: true }, [false, true]],
    ["private-room", "parent", { deleted: true }, [false, true]],
    ["general", "admin", { permission: "view" }, [false, false]],
    ["private-room", "child", { permission: "view" }, [false, false]],
    ["general", "admin", { permission: "none" }, [false, false]],
  ])("%s, a %s, %o", (kind, who, details, [onMessage, type]) => {
    const caller = actor(who, details.permission ?? "edit");
    const ruled = conversation(kind, {
      creator: false,
      member: details.member ?? true,
      closed: details.closed ?? false,
    });
    // Another member's message: none of these asks to be its author.
    const message = {
      authorId: OTHER,
      deletedAt: details.deleted === true ? new Date(1) : null,
      poll: null,
    };
    expect([
      mayReply(caller, ruled, message),
      mayReact(caller, ruled, message),
      mayPin(caller, ruled, message),
    ]).toEqual([onMessage, onMessage, onMessage]);
    expect(mayType(caller, ruled)).toBe(type);
    expect(messageCan(caller, ruled, message)).toMatchObject({
      reply: onMessage,
      react: onMessage,
      pin: onMessage,
    });
  });

  it("is the same on one's own message as on another's", () => {
    const ruled = conversation("general", { creator: false, member: true });
    for (const authorId of [ME, OTHER]) {
      expect(
        messageCan(actor("child"), ruled, { authorId, deletedAt: null, poll: null }),
      ).toMatchObject({
        reply: true,
        react: true,
        pin: true,
      });
    }
  });
});

describe("who may do what with a message's poll", () => {
  const open = { closed: null };

  it.each<
    [
      ConversationKind,
      Who,
      { author: boolean; closed?: boolean; deleted?: boolean; permission?: ChatPermission },
      [vote: boolean, close: boolean],
    ]
  >([
    ["general", "child", { author: true }, [true, true]],
    ["general", "child", { author: false }, [true, false]],
    ["family-room", "parent", { author: false }, [true, true]],
    // Outside General and family rooms the author alone closes it.
    ["private-room", "admin", { author: false }, [true, false]],
    // A closed direct message takes no votes, but its author may still close the poll.
    ["direct", "child", { author: true, closed: true }, [false, true]],
    ["general", "admin", { author: true, deleted: true }, [false, false]],
    ["general", "admin", { author: true, permission: "view" }, [false, false]],
  ])("%s, a %s, %o", (kind, who, details, expected) => {
    const caller = actor(who, details.permission ?? "edit");
    const ruled = conversation(kind, {
      creator: false,
      member: true,
      closed: details.closed ?? false,
    });
    const message = {
      authorId: details.author ? ME : OTHER,
      deletedAt: details.deleted === true ? new Date(1) : null,
      poll: open,
    };
    expect([mayVote(caller, ruled, message), mayClosePoll(caller, ruled, message)]).toEqual(
      expected,
    );
    const [vote, close] = expected;
    expect(pollCan(caller, ruled, message, open)).toEqual({ vote, close });
  });

  it("is nothing once the poll is closed, and never editing it", () => {
    const ruled = conversation("general", { creator: false, member: true });
    const message = { authorId: ME, deletedAt: null, poll: open };
    const closed = { closed: { by: ME, at: new Date(1) } };
    expect(pollCan(actor("admin"), ruled, message, closed)).toEqual({ vote: false, close: false });
    expect(mayEditMessage(actor("admin"), ruled, message)).toBe(false);
    expect(messageCan(actor("admin"), ruled, message)).toMatchObject({ edit: false, delete: true });
  });
});
