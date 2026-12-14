import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { problemMediaType, problemTypes } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  makeFamily,
  sessionCookieHeader,
  type Family,
  type SignedInTestMember,
} from "../../../test/support/members.ts";
import { fixtureModule } from "../../../test/fixture-module/index.ts";
import { modules as instanceModules } from "../../modules.ts";
import { migratedDatabase, temporaryFileStorage } from "../../test-support/test-app.ts";
import { families } from "../database/schema.ts";
import type { StoredFile } from "./file-storage.ts";

/** Bytes that differ from one position to the next, so a wrong slice shows. */
const CONTENT = Buffer.from(Array.from({ length: 5000 }, (_, index) => (index * 7 + 3) % 251));
const SIZE = CONTENT.length;
const FILE_NAME = "Zdjęcie z wakacji.png";

interface DownloadFixture {
  readonly family: Family;
  readonly member: SignedInTestMember;
  readonly file: StoredFile;
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
  vi.restoreAllMocks();
});

/**
 * A family on its own data folder, with a signed-in member and one stored image; a test module
 * owns the files whose ids are put in `owned`, as chat owns its messages' files.
 */
async function downloadFixture(owned: ReadonlySet<string> = new Set()): Promise<DownloadFixture> {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  cleanups.push(async () => {
    await storage.close();
    database.sqlite.close();
  });
  const owner = {
    ...fixtureModule(),
    files: { owns: (_context: unknown, fileId: string) => owned.has(fileId), storageUse: () => [] },
  };
  const family = await makeFamily({
    database,
    files: storage.files,
    modules: [...instanceModules, owner],
  });
  cleanups.push(async () => family.close());
  const member = await family.makeSignedInMember({ role: "child" });
  const file = await storage.files.store(Readable.from([CONTENT]), {
    familyId: family.familyId,
    ownerMemberId: member.member.id,
    name: FILE_NAME,
    mediaType: "image/png",
  });
  return { family, member, file };
}

async function download(
  { family, member, file }: DownloadFixture,
  headers: Readonly<Record<string, string>> = {},
  method: "GET" | "HEAD" = "GET",
) {
  return family.app.inject({
    method,
    url: `/api/v1/files/${file.id}`,
    headers: { cookie: member.cookie, ...headers },
  });
}

describe("GET /api/v1/files/:fileId", () => {
  it("streams the whole file with its headers", async () => {
    const fixture = await downloadFixture();
    const response = await download(fixture);

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.equals(CONTENT)).toBe(true);
    expect(response.headers).toMatchObject({
      "content-type": "image/png",
      "content-length": String(SIZE),
      etag: `"${fixture.file.id}"`,
      "accept-ranges": "bytes",
      "cache-control": "private, no-cache",
      "x-content-type-options": "nosniff",
      "content-disposition": `inline; filename="Zdj_cie z wakacji.png"; filename*=UTF-8''Zdj%C4%99cie%20z%20wakacji.png`,
    });
    expect(response.headers["content-range"]).toBeUndefined();
  });

  it("answers HEAD with the same headers and no body, without opening the file", async () => {
    const fixture = await downloadFixture();
    const whole = await download(fixture);
    const openRead = vi.spyOn(fixture.family.files, "openRead");

    const response = await download(fixture, {}, "HEAD");

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("");
    expect(openRead).not.toHaveBeenCalled();
    const { date: _date, ...headers } = response.headers;
    const { date: _wholeDate, ...wholeHeaders } = whole.headers;
    expect(headers).toEqual(wholeHeaders);
  });

  it.each([
    ["bytes=0-9", 0, 9],
    ["bytes=10-", 10, SIZE - 1],
    ["bytes=-5", SIZE - 5, SIZE - 1],
    ["bytes=4990-99999", 4990, SIZE - 1],
  ])("answers %s with 206 and that slice", async (range, start, end) => {
    const response = await download(await downloadFixture(), { range });

    expect(response.statusCode).toBe(206);
    expect(response.rawPayload.equals(CONTENT.subarray(start, end + 1))).toBe(true);
    expect(response.headers["content-range"]).toBe(
      `bytes ${String(start)}-${String(end)}/${String(SIZE)}`,
    );
    expect(response.headers["content-length"]).toBe(String(end - start + 1));
    expect(response.headers["content-type"]).toBe("image/png");
  });

  it("answers HEAD with a range's headers, without opening the file", async () => {
    const fixture = await downloadFixture();
    const openRead = vi.spyOn(fixture.family.files, "openRead");

    const response = await download(fixture, { range: "bytes=0-9" }, "HEAD");

    expect(response.statusCode).toBe(206);
    expect(response.body).toBe("");
    expect(response.headers["content-range"]).toBe(`bytes 0-9/${String(SIZE)}`);
    expect(response.headers["content-length"]).toBe("10");
    expect(openRead).not.toHaveBeenCalled();
  });

  it.each(["bytes=0-9,20-29", "bytes=9-0", "bytes=abc", "lines=1-2"])(
    "answers %s with the whole file",
    async (range) => {
      const response = await download(await downloadFixture(), { range });

      expect(response.statusCode).toBe(200);
      expect(response.rawPayload.equals(CONTENT)).toBe(true);
      expect(response.headers["content-range"]).toBeUndefined();
    },
  );

  it("answers a range past the end with 416 and the file's size", async () => {
    const response = await download(await downloadFixture(), { range: `bytes=${String(SIZE)}-` });

    expect(response.statusCode).toBe(416);
    expect(response.headers["content-type"]).toContain(problemMediaType);
    expect(response.headers["content-range"]).toBe(`bytes */${String(SIZE)}`);
    expect(response.json()).toMatchObject({
      type: problemTypes.rangeNotSatisfiable,
      title: "The range is not satisfiable",
      status: 416,
    });
  });

  describe("If-None-Match", () => {
    it.each(["{etag}", "W/{etag}", "*", `"other", {etag}`])(
      "answers %s with 304 and no body",
      async (header) => {
        const fixture = await downloadFixture();
        const etag = `"${fixture.file.id}"`;
        const response = await download(fixture, {
          "if-none-match": header.replace("{etag}", etag),
          range: "bytes=0-9",
        });

        expect(response.statusCode).toBe(304);
        expect(response.body).toBe("");
        expect(response.headers).toMatchObject({
          etag,
          "accept-ranges": "bytes",
          "cache-control": "private, no-cache",
        });
        expect(response.headers["content-range"]).toBeUndefined();
      },
    );

    it("answers another ETag with the whole file", async () => {
      const response = await download(await downloadFixture(), { "if-none-match": '"other"' });

      expect(response.statusCode).toBe(200);
      expect(response.rawPayload.equals(CONTENT)).toBe(true);
    });
  });

  describe("If-Range", () => {
    it("answers the range when it holds the file's ETag", async () => {
      const fixture = await downloadFixture();
      const response = await download(fixture, {
        range: "bytes=0-9",
        "if-range": `"${fixture.file.id}"`,
      });

      expect(response.statusCode).toBe(206);
      expect(response.rawPayload.equals(CONTENT.subarray(0, 10))).toBe(true);
    });

    it.each(['"other"', "W/{etag}", "*", "Tue, 15 Nov 1994 08:12:31 GMT"])(
      "answers the whole file for %s",
      async (header) => {
        const fixture = await downloadFixture();
        const response = await download(fixture, {
          range: "bytes=0-9",
          "if-range": header.replace("{etag}", `"${fixture.file.id}"`),
        });

        expect(response.statusCode).toBe(200);
        expect(response.rawPayload.equals(CONTENT)).toBe(true);
      },
    );
  });

  it("answers an unknown file with 404 and a malformed id with 400", async () => {
    const fixture = await downloadFixture();
    const headers = { cookie: fixture.member.cookie };

    const unknown = await fixture.family.app.inject({
      method: "GET",
      url: `/api/v1/files/${randomUUID()}`,
      headers,
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ type: problemTypes.notFound });

    const malformed = await fixture.family.app.inject({
      method: "GET",
      url: "/api/v1/files/not-an-id",
      headers,
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ type: problemTypes.validationFailed });
  });

  it("answers 401 to a caller who isn't signed in", async () => {
    const fixture = await downloadFixture();
    const url = `/api/v1/files/${fixture.file.id}`;

    const noSession = await fixture.family.app.inject({ method: "GET", url });
    const unknownSession = await fixture.family.app.inject({
      method: "GET",
      url,
      headers: { cookie: sessionCookieHeader("not-a-session") },
    });

    for (const response of [noSession, unknownSession]) {
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ type: problemTypes.signInRequired });
      expect(response.headers["etag"]).toBeUndefined();
    }
  });

  it("answers another family's file with the same 404 as an unknown one", async () => {
    const fixture = await downloadFixture();
    const { family } = fixture;
    const otherFamilyId = randomUUID();
    family.database.db.insert(families).values({ id: otherFamilyId, createdAt: new Date() }).run();
    const otherFile = await family.files.store(Readable.from([CONTENT]), {
      familyId: otherFamilyId,
      ownerMemberId: randomUUID(),
      name: "secret.png",
      mediaType: "image/png",
    });

    const response = await family.app.inject({
      method: "GET",
      url: `/api/v1/files/${otherFile.id}`,
      headers: { cookie: fixture.member.cookie },
    });
    const unknown = await family.app.inject({
      method: "GET",
      url: `/api/v1/files/${randomUUID()}`,
      headers: { cookie: fixture.member.cookie },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual(unknown.json());
    expect(response.headers["etag"]).toBeUndefined();
  });

  it("answers a file a module owns with the same 404 as an unknown one, and others still download", async () => {
    const owned = new Set<string>();
    const fixture = await downloadFixture(owned);
    const { family, member } = fixture;
    const ownedFile = await family.files.store(Readable.from([CONTENT]), {
      familyId: family.familyId,
      ownerMemberId: member.member.id,
      name: "message.pdf",
      mediaType: "application/pdf",
    });
    owned.add(ownedFile.id);

    const answered = async (fileId: string, method: "GET" | "HEAD" = "GET") =>
      family.app.inject({
        method,
        url: `/api/v1/files/${fileId}`,
        headers: { cookie: member.cookie },
      });
    const response = await answered(ownedFile.id);
    const head = await answered(ownedFile.id, "HEAD");
    const unknown = await answered(randomUUID());

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual(unknown.json());
    expect(head.statusCode).toBe(404);
    // A file no module owns, such as an avatar, still downloads here.
    expect((await download(fixture)).statusCode).toBe(200);
  });
});
