import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  DOCUMENTS_MODULE_KEY,
  problemTypes,
  type DocumentMember,
  type DocumentSummary,
  type FamilyDocument,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { Readable } from "node:stream";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { loadConfig } from "../../../../platform/config.ts";
import { files as storedFiles } from "../../../../platform/database/schema.ts";
import {
  MediaProcessingBusy,
  ModuleDataDeletion,
  ModuleRegistry,
  type ModuleDefinition,
  type ModuleFactory,
  type ModuleMedia,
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
import { mediaFixtures } from "../../../../test-support/media.ts";
import { documentsModule } from "../../index.ts";

interface Published {
  readonly type: string;
  readonly documentId: unknown;
  /** Whom it goes to, sorted. */
  readonly to: readonly string[];
}

interface Household extends Family {
  readonly storage: TestFileStorage;
  /** Every event Documents published, in order. */
  readonly published: Published[];
  definition(): ModuleDefinition;
}

const BASE = "/api/v1/documents";
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

/** A family on its own database and data folder, whose Documents records what it publishes. */
async function household(prepare?: ModuleMedia["prepare"]): Promise<Household> {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  cleanups.push(async () => {
    await storage.close();
    database.sqlite.close();
  });
  const published: Published[] = [];
  let built: ModuleDefinition | undefined;
  const recording: ModuleFactory = (platform) => {
    built = documentsModule({
      ...platform,
      media: prepare === undefined ? platform.media : { prepare },
      liveEvents: {
        publish(event, options) {
          if (options.audience.kind !== "members") throw new Error("Told to the whole module");
          const to = options.audience.memberIds.toSorted();
          published.push({ type: event.type, documentId: event["documentId"], to });
          platform.liveEvents.publish(event, options);
        },
      },
    });
    return built;
  };
  const family = await makeFamily({
    database,
    files: storage.files,
    config: { ...loadConfig({}), dataDir: storage.dataDir },
    modules: instanceModules.map((module) => (module === documentsModule ? recording : module)),
  });
  cleanups.push(async () => family.close());
  return {
    ...family,
    storage,
    published,
    definition: () => {
      if (built === undefined) throw new Error("Documents was never built");
      return built;
    },
  };
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "HEAD" | "POST" | "PUT" | "DELETE",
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

async function expectStatus(response: Promise<InjectResponse>, status: number): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
}

async function expectProblem(
  response: Promise<InjectResponse>,
  status: number,
  type: ProblemType,
  reasons?: readonly string[],
): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  expect(answer.json()).toMatchObject({ type, ...(reasons === undefined ? {} : { reasons }) });
}

/** A PDF by its content, whose declared type is wrong on purpose: the server finds it out. */
function pdf(name = "policy.pdf"): UploadSource {
  return {
    name,
    mediaType: "text/html",
    content: Buffer.from(`%PDF-1.7 ${name}`),
  };
}

async function photo(): Promise<UploadSource> {
  const content = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "teal" },
  })
    .png()
    .toBuffer();
  return { name: "receipt.png", mediaType: "image/png", content };
}

async function uploaded(
  family: Family,
  member: SignedInTestMember,
  source: UploadSource = pdf(),
): Promise<string> {
  return uploadThroughTus(family.app, member.cookie, source);
}

interface Content {
  readonly title?: string;
  readonly category?: string;
  readonly note?: string;
  readonly expiresOn?: string | null;
  readonly fileIds?: readonly string[];
}

async function added(
  family: Family,
  member: SignedInTestMember,
  content: Content = {},
): Promise<FamilyDocument> {
  const fileIds = content.fileIds ?? [await uploaded(family, member)];
  return answered<FamilyDocument>(
    call(family, member, "POST", BASE, { title: "Home insurance", ...content, fileIds }),
    201,
  );
}

async function shared(
  family: Family,
  member: SignedInTestMember,
  documentId: string,
  sharing: "private" | "family" | "chosen",
  chosen: readonly SignedInTestMember[] = [],
): Promise<FamilyDocument> {
  return answered<FamilyDocument>(share(family, member, documentId, sharing, chosen));
}

async function share(
  family: Family,
  member: SignedInTestMember,
  documentId: string,
  sharing: "private" | "family" | "chosen",
  chosen: readonly SignedInTestMember[] = [],
): Promise<InjectResponse> {
  return call(family, member, "PUT", `${BASE}/${documentId}/sharing`, {
    sharing,
    chosenMemberIds: chosen.map((each) => each.member.id),
  });
}

async function renew(
  family: Family,
  member: SignedInTestMember,
  { id, version }: FamilyDocument,
  expiresOn: string,
  fileId?: string,
): Promise<InjectResponse> {
  const fileIds = [fileId ?? (await uploaded(family, member, pdf("renewed.pdf")))];
  return call(family, member, "POST", `${BASE}/${id}/renewals`, {
    expiresOn,
    fileIds,
    baseVersion: version,
  });
}

/** The whole content an edit sends, as the document has it, with what the test changes. */
function editOf(document: FamilyDocument, content: Content = {}): object {
  const { title, category, note, expiresOn, files, version } = document;
  const fileIds = files.map((file) => file.id);
  return { title, category, note, expiresOn, fileIds, baseVersion: version, ...content };
}

async function listed(
  family: Family,
  member: SignedInTestMember,
  query = "",
): Promise<readonly string[]> {
  const { documents } = await answered<{ documents: DocumentSummary[] }>(
    call(family, member, "GET", `${BASE}${query}`),
  );
  return documents.map((document) => document.title);
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
): Promise<void> {
  await expectStatus(
    call(family, admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [DOCUMENTS_MODULE_KEY]: permission },
    }),
    200,
  );
}

async function removeMember(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  await expectStatus(call(family, admin, "DELETE", `/api/v1/members/${member.member.id}`), 204);
}

/** The members' ids, sorted as a published event has them. */
function idsOf(...members: readonly SignedInTestMember[]): string[] {
  return members.map((each) => each.member.id).toSorted();
}

/** Every address of the document's bytes: its files' and copies', earlier versions' too. */
function fileUrlsOf(document: FamilyDocument): string[] {
  return [document, ...document.history]
    .flatMap((version) => version.files)
    .flatMap((file) => [file.downloadUrl, file.thumbnailUrl, file.displayUrl])
    .filter((url) => url !== null);
}

/** Checks each way in to a document the member may not see answers as if there were none. */
async function expectUnreachable(
  family: Household,
  member: SignedInTestMember,
  document: FamilyDocument,
): Promise<void> {
  expect(await listed(family, member)).not.toContain(document.title);
  expect(await listed(family, member, "?query=insurance")).toEqual([]);
  const { id: memberId, role, isAdmin } = member.member;
  const found = family.definition().search?.find({
    familyId: family.familyId,
    member: { memberId, role, isAdmin },
    query: "insurance",
    limit: 20,
    outsideCalendars: false,
    reaches: () => true,
  });
  expect(found).toEqual([]);

  const url = `${BASE}/${document.id}`;
  for (const each of [url, ...fileUrlsOf(document)]) {
    await expectProblem(call(family, member, "GET", each), 404, problemTypes.notFound);
    await expectStatus(call(family, member, "HEAD", each), 404);
  }
  await expectProblem(
    call(family, member, "PUT", url, editOf(document)),
    404,
    problemTypes.notFound,
  );
  await expectProblem(renew(family, member, document, "2099-01-01"), 404, problemTypes.notFound);
  await expectProblem(share(family, member, document.id, "family"), 404, problemTypes.notFound);
  await expectProblem(call(family, member, "DELETE", url), 404, problemTypes.notFound);
}

/** An admin, two Parents and a Child, and a document of Ann's with a photo, a PDF and a history. */
async function annsDocument() {
  const family = await household();
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const ann = await family.makeSignedInMember({ role: "parent" });
  const ben = await family.makeSignedInMember({ role: "parent" });
  const cat = await family.makeSignedInMember({ role: "child" });
  const first = await added(family, ann, {
    fileIds: [await uploaded(family, ann, await photo()), await uploaded(family, ann)],
    expiresOn: "2030-05-12",
  });
  const document = await answered<FamilyDocument>(renew(family, ann, first, "2031-05-12"), 201);
  return { family, admin, ann, ben, cat, first, document };
}

describe("who sees a document", () => {
  it("keeps a private document, its files and history from everyone else, a Parent and an admin too", async () => {
    const { family, admin, ann, ben, document } = await annsDocument();

    expect(await listed(family, ann, "?query=insurance")).toEqual(["Home insurance"]);
    // A photo with its two copies, and the PDFs of both versions.
    expect(fileUrlsOf(document)).toHaveLength(5);
    for (const url of fileUrlsOf(document)) {
      await expectStatus(call(family, ann, "GET", url), 200);
    }
    for (const other of [admin, ben]) await expectUnreachable(family, other, document);
    expect(new Set(family.published.flatMap((event) => event.to))).toEqual(
      new Set([ann.member.id]),
    );
  });

  it("serves no document's file or copy on the generic files route, its owner's neither", async () => {
    const { family, ann, document } = await annsDocument();
    const ids = family.database.db.select({ id: storedFiles.id }).from(storedFiles).all();
    expect(ids).toHaveLength(fileUrlsOf(document).length);
    for (const { id } of ids)
      await expectStatus(call(family, ann, "GET", `/api/v1/files/${id}`), 404);
  });

  it("shows it to the members chosen only, and takes it and its files back from who is left out", async () => {
    const { family, admin, ann, ben, cat, document } = await annsDocument();
    family.published.length = 0;

    await shared(family, ann, document.id, "chosen", [ben, cat]);
    for (const url of fileUrlsOf(document)) {
      await expectStatus(call(family, cat, "GET", url), 200);
    }
    await expectUnreachable(family, admin, document);

    await shared(family, ann, document.id, "chosen", [ben]);
    await expectProblem(
      call(family, cat, "GET", `${BASE}/${document.id}`),
      404,
      problemTypes.notFound,
    );
    for (const url of fileUrlsOf(document)) {
      // A copy the browser kept doesn't stay readable either.
      await expectStatus(call(family, cat, "GET", url, undefined, { "if-none-match": "*" }), 404);
    }

    const documentId = document.id;
    expect(family.published).toEqual([
      { type: "documents.document-shown", documentId, to: idsOf(ben, cat) },
      { type: "documents.document-changed", documentId, to: idsOf(ann) },
      { type: "documents.document-hidden", documentId, to: idsOf(cat) },
      { type: "documents.document-changed", documentId, to: idsOf(ann, ben) },
    ]);
  });

  it("hides a family document again once it is private, or the member's permission is none", async () => {
    const { family, admin, ann, ben, cat, document } = await annsDocument();
    await shared(family, ann, document.id, "family");
    expect(await listed(family, cat)).toEqual(["Home insurance"]);

    await setPermission(family, admin, cat, "none");
    for (const url of [`${BASE}/${document.id}`, ...fileUrlsOf(document)]) {
      await expectStatus(call(family, cat, "GET", url), 403);
    }

    await shared(family, ann, document.id, "private");
    await expectUnreachable(family, ben, document);
  });
});

describe("who may do what", () => {
  it("lets a Child with view read only, a Parent delete, and the owner alone change who sees it", async () => {
    const { family, ann, ben, cat, document } = await annsDocument();
    await shared(family, ann, document.id, "family");
    const url = `${BASE}/${document.id}`;

    const seenByCat = await answered<FamilyDocument>(call(family, cat, "GET", url));
    expect(seenByCat.actions).toEqual({
      edit: false,
      share: false,
      remind: false,
      makePrivate: false,
      delete: false,
    });
    await expectStatus(call(family, cat, "PUT", url, editOf(document)), 403);

    const edited = await answered<FamilyDocument>(
      call(family, ben, "PUT", url, editOf(document, { title: "House" })),
    );
    expect(edited).toMatchObject({ title: "House", ownerId: ann.member.id, version: 3 });
    expect(edited.updatedBy).toBe(ben.member.id);
    const reshared = await shared(family, ann, document.id, "chosen", [ben, cat]);
    expect(reshared.updatedBy).toBe(ben.member.id);
    await expectProblem(share(family, ben, document.id, "private"), 403, problemTypes.forbidden);
    await expectStatus(call(family, ben, "DELETE", url), 204);

    expect(await listed(family, ann)).toEqual([]);
    expect(family.database.sqlite.prepare("SELECT count(*) AS files FROM files").get()).toEqual({
      files: 0,
    });
    expect(family.published.at(-1)?.type).toBe("documents.document-deleted");
  });

  it("refuses to choose nobody, the owner, or a member who may not see Documents", async () => {
    const { family, admin, ann, ben, cat, document } = await annsDocument();
    await setPermission(family, admin, cat, "none");
    const refused = async (chosen: readonly SignedInTestMember[], reason: string) =>
      expectProblem(
        share(family, ann, document.id, "chosen", chosen),
        422,
        problemTypes.validationFailed,
        [reason],
      );
    await refused([], "members-not-chosen");
    await refused([ann, ben], "member-not-allowed");
    await refused([cat], "member-not-allowed");

    // One chosen before their permission became none stays chosen.
    await shared(family, ann, document.id, "chosen", [ben]);
    await setPermission(family, admin, ben, "none");
    await shared(family, ann, document.id, "chosen", [ben, admin]);
  });
});

describe("the members who can use Documents", () => {
  it("lists those with view or edit by name, for a member with view too, and nothing for one with none", async () => {
    const { family, admin, ann, ben, cat } = await annsDocument();
    await setPermission(family, admin, ben, "none");
    const { members } = await answered<{ members: DocumentMember[] }>(
      call(family, cat, "GET", `${BASE}/members`),
    );
    expect(members.map((each) => each.memberId).toSorted()).toEqual(idsOf(admin, ann, cat));
    const names = members.map((each) => each.displayName);
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)));
    await expectStatus(call(family, ben, "GET", `${BASE}/members`), 403);
  });
});

describe("editing and renewing", () => {
  it("keeps what a Renew replaced as history, and refuses a date not later", async () => {
    const { family, ann, first, document } = await annsDocument();
    expect(document).toMatchObject({ version: 2, expiresOn: "2031-05-12" });
    expect(document.files.map((file) => file.name)).toEqual(["renewed.pdf"]);
    expect(document.history).toEqual([
      expect.objectContaining({
        expiresOn: "2030-05-12",
        files: first.files,
        renewedBy: ann.member.id,
      }),
    ]);
    await expectProblem(
      renew(family, ann, document, "2031-05-12"),
      422,
      problemTypes.validationFailed,
      ["renewal-date-not-later"],
    );
  });

  it("adds, removes and reorders files by an edit, deleting the one left out for good", async () => {
    const family = await household();
    const ann = await family.makeSignedInMember({ role: "parent" });
    const [one, two, three] = [
      await uploaded(family, ann, pdf("1.pdf")),
      await uploaded(family, ann, pdf("2.pdf")),
      await uploaded(family, ann, pdf("3.pdf")),
    ];
    const document = await added(family, ann, { fileIds: [one, two] });

    const saved = await answered<FamilyDocument>(
      call(
        family,
        ann,
        "PUT",
        `${BASE}/${document.id}`,
        editOf(document, { fileIds: [three, two] }),
      ),
    );

    expect(saved.files.map((file) => file.name)).toEqual(["3.pdf", "2.pdf"]);
    expect(saved.history).toEqual([]);
    await family.files.unlinkPending();
    expect(await isFileOnDisk(family.storage.dataDir, one)).toBe(false);
    expect(await isFileOnDisk(family.storage.dataDir, two)).toBe(true);
  });

  it("refuses an edit or a Renew from an older version, naming the one it is now", async () => {
    const { family, ann, first } = await annsDocument();
    const spare = await uploaded(family, ann);
    const refusal = [409, problemTypes.documentChangedSince, ["2"]] as const;
    await expectProblem(call(family, ann, "PUT", `${BASE}/${first.id}`, editOf(first)), ...refusal);
    await expectProblem(renew(family, ann, first, "2032-01-01", spare), ...refusal);
    // The upload of the Renew refused can still be used.
    await added(family, ann, { fileIds: [spare] });
  });

  it("keeps neither files nor change when the document is hidden while its photo is prepared", async () => {
    let whilePreparing: (() => Promise<unknown>) | undefined;
    const family = await household(async (_source, store) => {
      const file = { name: "p.png", mediaType: "image/png" };
      const make = async () => store({ ...file, open: () => Readable.from([Buffer.from("p")]) });
      const [original, thumbnail, display] = [await make(), await make(), await make()];
      await whilePreparing?.();
      return {
        kind: "image",
        original,
        copies: { thumbnail, display, width: 1, height: 1 },
      };
    });
    const ann = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const document = await added(family, ann);
    await shared(family, ann, document.id, "family");
    const fileId = await uploaded(family, ben, await photo());
    whilePreparing = async () => shared(family, ann, document.id, "private");

    await expectProblem(
      renew(family, ben, document, "2040-01-01", fileId),
      404,
      problemTypes.notFound,
    );

    // Only Ann's PDF and Ben's upload are left.
    expect(family.database.sqlite.prepare("SELECT count(*) AS files FROM files").get()).toEqual({
      files: 2,
    });
  });
});

describe("files", () => {
  it("prepares a photo with its copies, and serves a PDF as one whatever was declared", async () => {
    const { family, ann, first } = await annsDocument();
    const [image, paper] = first.files;
    if (image === undefined || paper === undefined) throw new Error("Two files were expected");
    expect(image).toMatchObject({ mediaType: "image/png", width: 40, height: 30 });
    expect(paper).toMatchObject({ mediaType: "application/pdf", thumbnailUrl: null, width: null });

    const whole = await call(family, ann, "GET", paper.downloadUrl);
    expect(whole.headers["content-type"]).toBe("application/pdf");
    expect(whole.headers["content-disposition"]).toContain("inline");
    const part = await call(family, ann, "GET", paper.downloadUrl, undefined, {
      range: "bytes=0-4",
    });
    expect([part.statusCode, part.body]).toEqual([206, "%PDF-"]);
    const head = await call(family, ann, "HEAD", paper.downloadUrl);
    expect([head.statusCode, head.body]).toEqual([200, ""]);
    expect(head.headers["content-length"]).toBe(String(paper.size));
    await expectStatus(call(family, ann, "GET", `${paper.downloadUrl}/thumbnail`), 404);
  });

  it("refuses no file, too many, one twice, another member's, and one that is no photo or PDF", async () => {
    const family = await household();
    const ann = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const mine = await uploaded(family, ann);
    const theirs = await uploaded(family, ben);
    const text = await uploaded(family, ann, {
      name: "fake.pdf",
      mediaType: "application/pdf",
      content: Buffer.from("no PDF at all"),
    });
    const video = await uploaded(family, ann, {
      name: "clip.mp4",
      mediaType: "video/mp4",
      content: await readFile(join(mediaFixtures, "video-h264-loci.mp4")),
    });
    const refused = async (fileIds: readonly string[], ...reasons: string[]) =>
      expectProblem(
        call(family, ann, "POST", BASE, { title: "Car", fileIds }),
        422,
        problemTypes.validationFailed,
        reasons,
      );

    await refused([], "file-count-not-allowed");
    await refused(
      Array.from({ length: 11 }, () => crypto.randomUUID()),
      "file-count-not-allowed",
    );
    await refused([mine, mine], "duplicate-file");
    await refused([mine, theirs], "file-not-usable");
    await refused([mine, text], "file-type-not-supported", text);
    await refused([mine, video], "file-type-not-supported", video);

    // Nothing was kept of what was refused, and the good upload can still be used.
    expect(family.database.sqlite.prepare("SELECT count(*) AS files FROM files").get()).toEqual({
      files: 4,
    });
    await added(family, ann, { fileIds: [mine] });
  });

  it("answers busy with Retry-After, the upload still usable", async () => {
    const family = await household(async () => {
      throw new MediaProcessingBusy(5);
    });
    const ann = await family.makeSignedInMember({ role: "parent" });
    const fileId = await uploaded(family, ann, await photo());
    const answer = await call(family, ann, "POST", BASE, { title: "Car", fileIds: [fileId] });
    expect(answer.statusCode, answer.body).toBe(503);
    expect(answer.headers["retry-after"]).toBe("5");
    expect(family.files.getFile(family.familyId, fileId)).toBeDefined();
  });
});

describe("finding a document", () => {
  it("lists what expires next first, and finds by title, category name and note, never by history", async () => {
    const family = await household();
    const ann = await family.makeSignedInMember({ role: "parent" });
    const inspection = await added(family, ann, {
      title: "Inspection",
      category: "car",
      expiresOn: "2090-01-01",
    });
    await added(family, ann, { title: "Żaneta's passport", category: "identity" });
    await added(family, ann, { title: "Old lease", expiresOn: "2001-01-01" });
    await added(family, ann, { title: "Flat", note: "Paid in May", expiresOn: "2080-01-01" });
    await expectStatus(renew(family, ann, inspection, "2091-01-01"), 201);

    expect(await listed(family, ann)).toEqual([
      "Flat",
      "Inspection",
      "Żaneta's passport",
      "Old lease",
    ]);
    expect(await listed(family, ann, "?query=zan+pass")).toEqual(["Żaneta's passport"]);
    expect(await listed(family, ann, "?query=may")).toEqual(["Flat"]);
    // "Samochód" is the car category in Polish, the language of a member who chose none.
    expect(await listed(family, ann, "?query=samoch")).toEqual(["Inspection"]);
    expect(await listed(family, ann, "?query=policy")).toEqual([]);
    expect(await listed(family, ann, "?category=identity")).toEqual(["Żaneta's passport"]);
  });
});

describe("removing a member and deleting the data", () => {
  it("deletes the member's private documents and keeps the shared ones, which others stand in for", async () => {
    const { family, admin, ann, ben, document: kept } = await annsDocument();
    await shared(family, ann, kept.id, "chosen", [ben]);
    const secret = await added(family, ann, { title: "Secret" });
    family.published.length = 0;

    await removeMember(family, admin, ann);
    await family.files.unlinkPending();

    expect(family.published).toEqual([
      { type: "documents.document-changed", documentId: kept.id, to: [ben.member.id] },
    ]);
    for (const file of secret.files) {
      expect(await isFileOnDisk(family.storage.dataDir, file.id)).toBe(false);
    }
    const seen = await answered<FamilyDocument>(call(family, ben, "GET", `${BASE}/${kept.id}`));
    expect(seen.actions).toEqual({
      edit: true,
      share: true,
      remind: true,
      makePrivate: false,
      delete: true,
    });
    await expectProblem(
      share(family, ben, kept.id, "private"),
      422,
      problemTypes.validationFailed,
      ["no-owner"],
    );

    // Nobody else saw it, and it has no owner to be private for.
    await removeMember(family, admin, ben);
    expect(family.database.sqlite.prepare("SELECT count(*) AS n FROM documents").get()).toEqual({
      n: 0,
    });
    expect(family.database.sqlite.prepare("SELECT count(*) AS n FROM files").get()).toEqual({
      n: 0,
    });
  });

  it("makes a document private again when the only member chosen is removed", async () => {
    const { family, admin, ann, ben, document } = await annsDocument();
    await shared(family, ann, document.id, "chosen", [ben]);
    await removeMember(family, admin, ben);
    expect(
      await answered<FamilyDocument>(call(family, ann, "GET", `${BASE}/${document.id}`)),
    ).toMatchObject({ sharing: "private", chosenMemberIds: [], version: document.version });
  });

  it("deletes every document with its files, whose use Settings counts by who added them", async () => {
    const { family, ann, ben, document } = await annsDocument();
    await shared(family, ann, document.id, "chosen", [ben]);
    const definition = family.definition();
    const context = { tx: family.database.db, familyId: family.familyId };
    // The photo and both PDFs; its copies add to the bytes only.
    expect(definition.files?.storageUse(context)).toMatchObject([
      { memberId: ann.member.id, fileCount: 3 },
    ]);

    await new ModuleDataDeletion({
      registry: new ModuleRegistry([definition]),
      database: family.database,
      familyId: family.familyId,
      files: family.files,
      notifications: { deleteForModule: () => undefined },
      madeThrough: { deleteForModule: () => undefined },
      logger: silentLogger,
    }).delete(DOCUMENTS_MODULE_KEY);

    expect(await listed(family, ann)).toEqual([]);
    expect(family.database.sqlite.prepare("SELECT count(*) AS n FROM files").get()).toEqual({
      n: 0,
    });
  });
});
