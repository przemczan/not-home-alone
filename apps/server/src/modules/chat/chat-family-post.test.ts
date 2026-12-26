import {
  CHAT_MODULE_KEY,
  chatRoutes,
  NOTES_MODULE_KEY,
  noteSchema,
  notificationsRoutes,
  type ChatConversation,
  type ChatMessage,
  type NotificationPage,
  type StoredLink,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import {
  noFilesToRemove,
  type FamilyPosted,
  type ModuleFactory,
  type ModuleFamilyPosts,
} from "../../platform/modules/index.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import { LinkNotAvailable } from "./domain/errors.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A module for this test only, standing in for one that posts to the family, such as Location. */
class FamilyPostProbe {
  #posts: ModuleFamilyPosts | undefined;

  readonly module: ModuleFactory = (platform) => {
    this.#posts = platform.familyPosts;
    return {
      key: "post-probe",
      nameKey: "name",
      roleDefaults: { parent: "edit", child: "edit" },
      routes: [],
      eventTypes: [],
      memberRemoved: () => noFilesToRemove,
      deleteData: () => noFilesToRemove,
    };
  };

  get posts(): ModuleFamilyPosts {
    if (this.#posts === undefined) throw new Error("The post probe wasn't built into an app");
    return this.#posts;
  }
}

/** A family on the instance's modules: an admin, Ann who posts, and Ben who reads. */
async function postingFamily() {
  const probe = new FamilyPostProbe();
  const family = await makeFamily({ modules: [...instanceModules, probe.module] });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const ann = await family.makeSignedInMember({ role: "child", displayName: "Ann" });
  const ben = await family.makeSignedInMember({ role: "parent", displayName: "Ben" });
  return { family, probe, admin, ann, ben };
}

type PostingFamily = Awaited<ReturnType<typeof postingFamily>>;

async function send(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PUT",
  url: string,
  payload?: object,
): Promise<unknown> {
  const response = await family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response.body === "" ? undefined : response.json();
}

/** Posts as the member, in a transaction of its own, as a module's service would. */
function postAs(
  { family, probe }: PostingFamily,
  member: SignedInTestMember,
  text: string,
  link?: StoredLink,
): FamilyPosted {
  return family.database.sqlite.transaction(() =>
    probe.posts.post({
      familyId: family.familyId,
      author: { memberId: member.member.id, role: member.member.role, isAdmin: false },
      postedByModule: "post-probe",
      text,
      ...(link === undefined ? {} : { link }),
    }),
  )();
}

async function general(family: Family, member: SignedInTestMember): Promise<ChatConversation> {
  const { conversations } = chatRoutes.listConversations.responses[200].parse(
    await send(family, member, "GET", "/api/v1/chat/conversations"),
  );
  const found = conversations.find((each) => each.kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found;
}

async function generalMessages(family: Family, member: SignedInTestMember): Promise<ChatMessage[]> {
  const { id } = await general(family, member);
  return chatRoutes.listMessages.responses[200].parse(
    await send(family, member, "GET", `/api/v1/chat/conversations/${id}/messages`),
  ).messages;
}

async function chatNotificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<NotificationPage["notifications"]> {
  const page = notificationsRoutes.listNotifications.responses[200].parse(
    await send(family, member, "GET", "/api/v1/notifications"),
  );
  return page.notifications.filter((each) => each.moduleKey === CHAT_MODULE_KEY);
}

async function sharedNote(family: Family, owner: SignedInTestMember): Promise<string> {
  const note = noteSchema.parse(
    await send(family, owner, "POST", "/api/v1/notes/notes", { title: "Holiday plans", text: "" }),
  );
  await send(family, owner, "PUT", `/api/v1/notes/notes/${note.id}/shared`);
  return note.id;
}

describe("chat's family posts", () => {
  it("posts to General as the author, making General when nobody listed it yet", async () => {
    const setup = await postingFamily();
    const { family, ann, ben } = setup;

    await postAs(setup, ann, "I'm home").afterCommit();

    const [message] = await generalMessages(family, ben);
    expect(message).toMatchObject({ authorId: ann.member.id, text: "I'm home", link: null });
  });

  it("posts the link as the author sees it", async () => {
    const setup = await postingFamily();
    const noteId = await sharedNote(setup.family, setup.ben);

    await postAs(setup, setup.ann, "Look", {
      module: NOTES_MODULE_KEY,
      itemId: noteId,
    }).afterCommit();

    const [message] = await generalMessages(setup.family, setup.ben);
    expect(message?.link).toMatchObject({
      state: "available",
      module: NOTES_MODULE_KEY,
      itemId: noteId,
      title: "Holiday plans",
    });
  });

  it("refuses a link that isn't available to the author, posting nothing", async () => {
    const setup = await postingFamily();
    const link = { module: NOTES_MODULE_KEY, itemId: "no-such-note" };

    expect(() => postAs(setup, setup.ann, "Look", link)).toThrow(LinkNotAvailable);

    expect(await generalMessages(setup.family, setup.ben)).toEqual([]);
  });

  it("tells the conversation's readers only once the caller runs afterCommit", async () => {
    const setup = await postingFamily();
    const { family, ann, ben } = setup;

    const posted = postAs(setup, ann, "I'm home");

    expect(await chatNotificationsOf(family, ben)).toEqual([]);
    await posted.afterCommit();
    expect(await chatNotificationsOf(family, ben)).toEqual([
      expect.objectContaining({ type: "chat.room-message" }),
    ]);
  });

  it("leaves nothing when the caller's transaction rolls back", async () => {
    const setup = await postingFamily();
    const { family, probe, ann, ben } = setup;

    expect(() =>
      family.database.sqlite.transaction(() => {
        probe.posts.post({
          familyId: family.familyId,
          author: { memberId: ann.member.id, role: "child", isAdmin: false },
          postedByModule: "post-probe",
          text: "I'm home",
        });
        throw new Error("The caller's next step failed");
      })(),
    ).toThrow("The caller's next step failed");

    expect(await generalMessages(family, ben)).toEqual([]);
    expect(await chatNotificationsOf(family, ben)).toEqual([]);
  });

  it("refuses an author with view on chat, and everyone while chat is off", async () => {
    const setup = await postingFamily();
    const { family, probe, admin, ann, ben } = setup;
    const author = { memberId: ann.member.id, role: "child", isAdmin: false } as const;
    await send(family, admin, "PUT", `/api/v1/members/${ann.member.id}/permissions`, {
      permissions: { [CHAT_MODULE_KEY]: "view" },
    });

    expect(probe.posts.refusal(author)).toBe("permission-too-low");
    expect(() => postAs(setup, ann, "I'm home")).toThrow(
      expect.objectContaining({ refusal: "permission-too-low" }),
    );

    await send(family, admin, "PUT", `/api/v1/modules/${CHAT_MODULE_KEY}/switch`, { on: false });
    expect(probe.posts.refusal(author)).toBe("switched-off");
    expect(probe.posts.refusal({ memberId: ben.member.id, role: "parent", isAdmin: false })).toBe(
      "switched-off",
    );
  });
});
