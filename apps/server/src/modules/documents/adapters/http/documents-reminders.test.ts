import {
  DOCUMENTS_MODULE_KEY,
  problemTypes,
  type DocumentReminderChoice,
  type DocumentSummary,
  type FamilyDocument,
  type Permission,
} from "@nothomealone/contracts";
import { asc, eq } from "drizzle-orm";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { loadConfig } from "../../../../platform/config.ts";
import { notifications, reminders } from "../../../../platform/database/schema.ts";
import { NotificationTextRenderer } from "../../../../platform/notifications/notification-text.ts";
import { paramsOf } from "../../../../platform/notifications/reminders.ts";
import { REMINDER_CHECK_INTERVAL_MS } from "../../../../platform/notifications/reminder-timer.ts";
import {
  apiHeaders,
  migratedDatabase,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { uploadThroughTus } from "../../../../test-support/uploads.ts";

/** The fake clock's now: 11:00 in Warsaw, the family's time zone. */
const NOW = "2027-01-10T10:00:00.000Z";
const BASE = "/api/v1/documents";

interface Household extends Family {
  readonly admin: SignedInTestMember;
  readonly ann: SignedInTestMember;
  readonly ben: SignedInTestMember;
  readonly cat: SignedInTestMember;
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
  vi.useRealTimers();
});

/** An admin, the Parents Ann and Ben and the Child Cat, on fake timeouts the reminder timer uses. */
async function household(): Promise<Household> {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  cleanups.push(async () => {
    await storage.close();
    database.sqlite.close();
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const family = await makeFamily({
    database,
    files: storage.files,
    config: { ...loadConfig({}), dataDir: storage.dataDir },
  });
  cleanups.push(async () => family.close());
  family.clock.set(NOW);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const ann = await family.makeSignedInMember({ role: "parent" });
  const ben = await family.makeSignedInMember({ role: "parent" });
  const cat = await family.makeSignedInMember({ role: "child" });
  family.database.sqlite.prepare("UPDATE families SET time_zone = ?").run("Europe/Warsaw");
  return { ...family, admin, ann, ben, cat };
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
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

async function expectStatus(response: Promise<InjectResponse>, status: number): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
}

async function uploaded(family: Family, member: SignedInTestMember): Promise<string> {
  return uploadThroughTus(family.app, member.cookie, {
    name: "policy.pdf",
    mediaType: "application/pdf",
    content: Buffer.from("%PDF-1.7"),
  });
}

async function added(
  family: Family,
  member: SignedInTestMember,
  expiresOn: string | null,
  title = "Car inspection",
): Promise<FamilyDocument> {
  const fileIds = [await uploaded(family, member)];
  return answered(call(family, member, "POST", BASE, { title, expiresOn, fileIds }), 201);
}

async function share(
  family: Family,
  member: SignedInTestMember,
  { id }: FamilyDocument,
  sharing: "private" | "family" | "chosen",
  chosen: readonly SignedInTestMember[] = [],
): Promise<FamilyDocument> {
  const payload = { sharing, chosenMemberIds: idsOf(...chosen) };
  return answered(call(family, member, "PUT", `${BASE}/${id}/sharing`, payload));
}

async function remind(
  family: Family,
  member: SignedInTestMember,
  { id }: FamilyDocument,
  choices: readonly DocumentReminderChoice[],
  picked: readonly SignedInTestMember[] = [],
): Promise<InjectResponse> {
  return call(family, member, "PUT", `${BASE}/${id}/reminders`, {
    reminders: choices,
    remindedMemberIds: idsOf(...picked),
  });
}

async function edit(
  family: Family,
  member: SignedInTestMember,
  document: FamilyDocument,
  changed: object,
): Promise<FamilyDocument> {
  const { id, title, category, note, expiresOn, files, version } = document;
  const content = { title, category, note, expiresOn, fileIds: files.map((file) => file.id) };
  const payload = { ...content, baseVersion: version, ...changed };
  return answered(call(family, member, "PUT", `${BASE}/${id}`, payload));
}

async function setPermission(
  family: Household,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, family.admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [DOCUMENTS_MODULE_KEY]: permission },
    }),
  );
}

async function removeMember(family: Household, member: SignedInTestMember): Promise<void> {
  await expectStatus(
    call(family, family.admin, "DELETE", `/api/v1/members/${member.member.id}`),
    204,
  );
}

function idsOf(...members: readonly SignedInTestMember[]): string[] {
  return members.map((each) => each.member.id);
}

/** Moves the clock to the moment, and the timeouts by the minute the timer sleeps at most. */
async function moveTo(family: Family, moment: string): Promise<void> {
  family.clock.set(moment);
  await vi.advanceTimersByTimeAsync(REMINDER_CHECK_INTERVAL_MS);
}

/** The moments still to come, of the member or of everyone, earliest first. */
function momentsOf(family: Family, ...members: readonly SignedInTestMember[]): string[] {
  const memberIds = idsOf(...members);
  return family.database.db
    .select()
    .from(reminders)
    .where(eq(reminders.moduleKey, DOCUMENTS_MODULE_KEY))
    .orderBy(asc(reminders.moment))
    .all()
    .filter((row) => members.length === 0 || memberIds.includes(row.memberId))
    .map((row) => row.moment.toISOString());
}

/** Whom the stored notifications about documents are for, sorted. */
function notified(family: Family): string[] {
  return family.database.db
    .select({ memberId: notifications.memberId })
    .from(notifications)
    .where(eq(notifications.moduleKey, DOCUMENTS_MODULE_KEY))
    .all()
    .map((row) => row.memberId)
    .toSorted();
}

describe("a document's reminders", () => {
  it("are sent to the owner and those picked, telling only the title, time left and date", async () => {
    const family = await household();
    const { ann, ben, cat } = family;
    const document = await added(family, ann, "2027-05-12");
    expect(document).toMatchObject({ reminders: ["1-week", "1-month"], remindedMemberIds: [] });
    await share(family, ann, document, "family");
    await answered(remind(family, ann, document, ["1-week"], [ben]));
    // Warsaw is on summer time by then.
    expect(momentsOf(family)).toEqual(["2027-05-05T06:00:00.000Z", "2027-05-05T06:00:00.000Z"]);

    const [stored] = family.database.db.select().from(reminders).all();
    if (stored === undefined) throw new Error("No reminder is stored");
    const params = paramsOf(stored) ?? {};

    // Read as its rows, as every session is over by May.
    await moveTo(family, "2027-05-05T06:00:00.000Z");
    expect(notified(family)).toEqual(idsOf(ann, ben).toSorted());
    expect(notified(family)).not.toContain(cat.member.id);
    const [sent] = family.database.db
      .select()
      .from(notifications)
      .where(eq(notifications.memberId, ann.member.id))
      .all();
    expect(sent).toMatchObject({
      type: "documents.document-expires",
      link: `/documents/${document.id}`,
      params: stored.params,
    });
    expect(Object.keys(params).toSorted()).toEqual(["context", "date", "title"]);
    const source = {
      namespace: DOCUMENTS_MODULE_KEY,
      titleKey: "notifications.documentExpires.title",
      bodyKey: "notifications.documentExpires.body",
      params,
    };
    const texts = new NotificationTextRenderer("en");
    expect(texts.render(source, "en")).toEqual({
      title: "Car inspection expires in 1 week",
      body: "On May 12, 2027",
    });
    expect(texts.render(source, "pl")).toEqual({
      title: "Car inspection – termin mija za tydzień",
      body: "Dnia 12 maja 2027",
    });
  });

  it("follow the date and end with the document, taking back what was sent of the old date", async () => {
    const family = await household();
    const { ann } = family;
    // Its month before, 28 December, is past, so only the week before is left.
    const first = await added(family, ann, "2027-01-28");
    expect(momentsOf(family)).toEqual(["2027-01-21T07:00:00.000Z"]);
    await moveTo(family, "2027-01-21T07:00:00.000Z");
    expect(notified(family)).toHaveLength(1);

    const retitled = await edit(family, ann, first, { title: "Inspection" });
    expect(notified(family)).toHaveLength(1);
    const renewed = await answered<FamilyDocument>(
      call(family, ann, "POST", `${BASE}/${first.id}/renewals`, {
        expiresOn: "2027-12-31",
        fileIds: [await uploaded(family, ann)],
        baseVersion: retitled.version,
      }),
      201,
    );
    expect(notified(family)).toEqual([]);
    expect(momentsOf(family)).toEqual(["2027-11-30T07:00:00.000Z", "2027-12-24T07:00:00.000Z"]);

    const dateless = await edit(family, ann, renewed, { expiresOn: null });
    expect(momentsOf(family)).toEqual([]);
    await edit(family, ann, dateless, { expiresOn: "2027-12-31" });
    expect(momentsOf(family)).toHaveLength(2);
    await expectStatus(call(family, ann, "DELETE", `${BASE}/${first.id}`), 204);
    expect(momentsOf(family)).toEqual([]);
  });

  it("end for whoever it is hidden from, and sharing it again doesn't pick them", async () => {
    const family = await household();
    const { ann, ben, cat } = family;
    const document = await added(family, ann, "2027-02-10");
    await share(family, ann, document, "family");
    await answered(remind(family, ann, document, ["1-week", "1-month"], [ben, cat]));
    // 10 January at 08:00 is past, so only the week before is left.
    await moveTo(family, "2027-02-03T07:00:00.000Z");
    expect(notified(family)).toEqual(idsOf(ann, ben, cat).toSorted());
    await answered(remind(family, ann, document, ["on-the-day"], [ben, cat]));

    const hidden = await share(family, ann, document, "chosen", [ben]);
    expect(hidden.remindedMemberIds).toEqual(idsOf(ben));
    expect(momentsOf(family, cat)).toEqual([]);
    expect(notified(family)).toEqual(idsOf(ann, ben).toSorted());

    const again = await share(family, ann, document, "family");
    expect(again.remindedMemberIds).toEqual(idsOf(ben));
    expect(momentsOf(family, ann, ben)).toHaveLength(2);
  });

  it("don't reach a picked member while their permission is none, who stays picked", async () => {
    const family = await household();
    const { ann, ben } = family;
    const document = await added(family, ann, "2027-02-10");
    await share(family, ann, document, "family");
    await answered(remind(family, ann, document, ["1-week", "on-the-day"], [ben]));
    await setPermission(family, ben, "none");
    await moveTo(family, "2027-02-03T07:00:00.000Z");
    expect(notified(family)).toEqual(idsOf(ann));

    // The pick and what is still to come wait for the permission to be raised.
    const after = await answered<FamilyDocument>(
      call(family, ann, "GET", `${BASE}/${document.id}`),
    );
    expect(after.remindedMemberIds).toEqual(idsOf(ben));
    expect(momentsOf(family, ben)).toEqual(["2027-02-10T07:00:00.000Z"]);
  });

  it("are changed by the owner only, for members who can see it", async () => {
    const family = await household();
    const { ann, ben, cat } = family;
    const document = await added(family, ann, "2027-05-12");
    await share(family, ann, document, "chosen", [ben]);
    await answered(remind(family, cat, document, []), 403);
    await answered(remind(family, ben, document, []), 403);
    await answered(remind(family, family.admin, document, []), 404);

    const refused = async (response: Promise<InjectResponse>, reason: string): Promise<void> => {
      expect(await answered(response, 422)).toMatchObject({
        type: problemTypes.validationFailed,
        reasons: [reason],
      });
    };
    await refused(remind(family, ann, document, ["1-day"], [cat]), "member-not-allowed");
    await refused(remind(family, ann, document, ["1-day"], [ann]), "member-not-allowed");
    await refused(
      remind(family, ann, document, ["1-day", "1-day"]),
      "reminder-choices-not-allowed",
    );

    const none = await answered<FamilyDocument>(remind(family, ann, document, [], [ben]));
    expect(none).toMatchObject({ reminders: [], remindedMemberIds: idsOf(ben), version: 1 });
    expect(momentsOf(family)).toEqual([]);
  });

  it("go on to those with edit once the owner is removed, then to whoever is left", async () => {
    const family = await household();
    const { admin, ann, ben, cat } = family;
    const document = await added(family, ann, "2027-05-12");
    await share(family, ann, document, "chosen", [ben, cat]);

    await removeMember(family, ann);
    const read = async (member: SignedInTestMember) =>
      answered<FamilyDocument>(call(family, member, "GET", `${BASE}/${document.id}`));
    expect((await read(cat)).remindedMemberIds).toEqual(idsOf(ben));
    expect(momentsOf(family, ben)).toHaveLength(2);
    expect(momentsOf(family)).toHaveLength(2);

    await removeMember(family, ben);
    expect((await read(cat)).remindedMemberIds).toEqual(idsOf(cat));
    expect(momentsOf(family, cat)).toHaveLength(2);
    expect(momentsOf(family, admin)).toEqual([]);
  });

  it("pick those with edit at a later removal too, when a document with no owner has nobody picked", async () => {
    const family = await household();
    const { admin, ann, ben, cat } = family;
    const document = await added(family, ann, "2027-05-12");
    await share(family, ann, document, "family");
    await removeMember(family, ann);
    await answered(remind(family, ben, document, ["1-week"]));
    expect(momentsOf(family)).toEqual([]);

    await removeMember(family, cat);
    expect(momentsOf(family, admin, ben)).toHaveLength(2);
    expect(momentsOf(family)).toHaveLength(2);
  });

  it("move with the time zone of the member reminded", async () => {
    const family = await household();
    const { ann } = family;
    const document = await added(family, ann, "2027-02-10");
    await answered(remind(family, ann, document, ["on-the-day"]));
    await answered(
      call(family, ann, "PATCH", "/api/v1/account/profile", { timeZone: "America/New_York" }),
    );
    expect(momentsOf(family)).toEqual(["2027-02-10T13:00:00.000Z"]);
  });
});

it("lists what expires soon for the Today card: the first 5 the caller sees, and how many in all", async () => {
  const family = await household();
  const { ann, ben } = family;
  const expiringFor = async (member: SignedInTestMember) => {
    const answer = await answered<{ documents: DocumentSummary[]; total: number }>(
      call(family, member, "GET", `${BASE}/expiring-soon`),
    );
    return { titles: answer.documents.map((each) => each.title), total: answer.total };
  };
  const dates = {
    "Long expired": "2026-12-09",
    Expired: "2026-12-10",
    Soon: "2027-02-10",
    Later: "2027-02-11",
    Dateless: null,
    Today: "2027-01-10",
  };
  for (const [title, expiresOn] of Object.entries(dates))
    await added(family, ann, expiresOn, title);
  expect(await expiringFor(ann)).toEqual({ titles: ["Expired", "Today", "Soon"], total: 3 });
  expect(await expiringFor(ben)).toEqual({ titles: [], total: 0 });

  for (const title of ["A", "B", "C"]) await added(family, ann, "2027-01-11", title);
  expect(await expiringFor(ann)).toEqual({
    titles: ["Expired", "Today", "A", "B", "C"],
    total: 6,
  });
});
