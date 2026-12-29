import { createHash, randomBytes } from "node:crypto";
import { stat } from "node:fs/promises";
import { request as httpRequest, type ClientRequest } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { problemTypes } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../test/support/members.ts";
import {
  apiHeaders,
  buildTestApp,
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
  type TestFileStorage,
} from "../../../test-support/test-app.ts";
import { isFileOnDisk } from "../../../test-support/uploads.ts";
import type { Database } from "../../database/open.ts";
import { RateLimiter } from "../../http/rate-limit.ts";
import { DEFAULT_FILE_SETTINGS, FileSettings } from "../file-settings.ts";
import type { FreeSpace } from "../free-space.ts";
import { UploadClaims } from "./module-uploads.ts";
import { TusUploads, UPLOAD_CREATION_LIMIT } from "./tus-uploads.ts";
import { UploadRecords } from "./upload-records.ts";

const MIB = 1024 * 1024;
const CHUNK_MEDIA_TYPE = "application/offset+octet-stream";

/** Free space a test sets; plenty until it says otherwise. */
class FakeFreeSpace implements FreeSpace {
  bytes = 100 * 1024 * MIB;

  async availableBytes(): Promise<number> {
    return this.bytes;
  }
}

interface UploadsFixture {
  readonly family: Family;
  readonly database: Database;
  readonly storage: TestFileStorage;
  readonly freeSpace: FakeFreeSpace;
  readonly settings: FileSettings;
  readonly member: SignedInTestMember;
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

/** A family on its own database and data folder, with a signed-in member and fake free space. */
async function uploadsFixture(): Promise<UploadsFixture> {
  const database = migratedDatabase();
  const storage = await temporaryFileStorage(database);
  cleanups.push(async () => {
    await storage.close();
    database.sqlite.close();
  });
  const freeSpace = new FakeFreeSpace();
  const family = await makeFamily({ database, files: storage.files, freeSpace });
  cleanups.push(async () => family.close());
  const member = await family.makeSignedInMember({ role: "parent" });
  const settings = new FileSettings({
    db: database.db,
    familyId: family.familyId,
    clock: family.clock,
  });
  return { family, database, storage, freeSpace, settings, member };
}

function tusHeaders(member: SignedInTestMember | undefined): Record<string, string> {
  return {
    ...apiHeaders,
    "tus-resumable": "1.0.0",
    ...(member === undefined ? {} : { cookie: member.cookie }),
  };
}

function base64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

async function createUpload(
  fixture: UploadsFixture,
  length: number,
  options: { member?: SignedInTestMember; metadata?: string } = {},
): Promise<InjectResponse> {
  return fixture.family.app.inject({
    method: "POST",
    url: "/api/v1/uploads",
    headers: {
      ...tusHeaders(options.member ?? fixture.member),
      "upload-length": String(length),
      ...(options.metadata === undefined ? {} : { "upload-metadata": options.metadata }),
    },
  });
}

/** Creates an upload and answers its path, such as `/api/v1/uploads/<id>`. */
async function startUpload(
  fixture: UploadsFixture,
  length: number,
  metadata?: string,
): Promise<string> {
  const response = await createUpload(fixture, length, metadata === undefined ? {} : { metadata });
  expect(response.statusCode).toBe(201);
  const location = response.headers["location"];
  if (typeof location !== "string") throw new Error("No Location");
  return location;
}

async function patch(
  fixture: UploadsFixture,
  location: string,
  offset: number,
  payload: Buffer | Readable,
  member: SignedInTestMember = fixture.member,
): Promise<InjectResponse> {
  return fixture.family.app.inject({
    method: "PATCH",
    url: location,
    headers: {
      ...tusHeaders(member),
      "content-type": CHUNK_MEDIA_TYPE,
      "upload-offset": String(offset),
    },
    payload,
  });
}

async function head(
  fixture: UploadsFixture,
  location: string,
  member: SignedInTestMember = fixture.member,
): Promise<InjectResponse> {
  return fixture.family.app.inject({ method: "HEAD", url: location, headers: tusHeaders(member) });
}

async function offsetOf(fixture: UploadsFixture, location: string): Promise<number> {
  const response = await head(fixture, location);
  expect(response.statusCode).toBe(200);
  return Number(response.headers["upload-offset"]);
}

/** The incoming file of an upload, as its record names it. */
function incomingIdOf(database: Database, location: string): string | undefined {
  const uploadId = location.split("/").at(-1);
  return database.sqlite
    .prepare<[string], { incoming_id: string }>("SELECT incoming_id FROM uploads WHERE id = ?")
    .get(uploadId ?? "")?.incoming_id;
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function storedSha256(fixture: UploadsFixture, fileId: string): Promise<string> {
  const stream = await fixture.storage.files.openRead(fixture.family.familyId, fileId);
  if (stream === undefined) throw new Error(`No file ${fileId}`);
  return sha256(await buffer(stream));
}

/** The app listening on a free loopback port, for requests a test drops or streams for real. */
async function listen(fixture: UploadsFixture): Promise<number> {
  await fixture.family.app.listen({ host: "127.0.0.1", port: 0 });
  const address = fixture.family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  return address.port;
}

function realPatch(
  fixture: UploadsFixture,
  port: number,
  location: string,
  offset: number,
  contentLength: number,
): ClientRequest {
  return httpRequest({
    host: "127.0.0.1",
    port,
    method: "PATCH",
    path: location,
    headers: {
      ...tusHeaders(fixture.member),
      "content-type": CHUNK_MEDIA_TYPE,
      "upload-offset": String(offset),
      "content-length": String(contentLength),
    },
  });
}

async function until(condition: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error("The condition was never met");
    await sleep(25);
  }
}

describe("a whole upload", () => {
  it("stores the file once its last chunk arrives, answering its id on that PATCH and on HEAD", async () => {
    const fixture = await uploadsFixture();
    const bytes = randomBytes(3 * MIB);
    const location = await startUpload(
      fixture,
      bytes.length,
      `filename ${base64("photos/paragon.pdf")},filetype ${base64("application/pdf")}`,
    );
    expect(location).toMatch(/^\/api\/v1\/uploads\/[0-9a-f-]{36}$/);

    const first = await patch(fixture, location, 0, bytes.subarray(0, 2 * MIB));
    expect(first.statusCode).toBe(204);
    expect(first.headers["upload-offset"]).toBe(String(2 * MIB));
    expect(first.headers["upload-file-id"]).toBeUndefined();
    expect(first.headers["tus-resumable"]).toBe("1.0.0");

    const last = await patch(fixture, location, 2 * MIB, bytes.subarray(2 * MIB));
    expect(last.statusCode).toBe(204);
    expect(last.headers["upload-offset"]).toBe(String(bytes.length));
    const fileId = last.headers["upload-file-id"];
    if (typeof fileId !== "string") throw new Error("No Upload-File-Id");

    const status = await head(fixture, location);
    expect(status.statusCode).toBe(200);
    expect(status.headers).toMatchObject({
      "upload-offset": String(bytes.length),
      "upload-length": String(bytes.length),
      "upload-file-id": fileId,
      "cache-control": "no-store",
      "tus-resumable": "1.0.0",
    });
    expect(Date.parse(String(status.headers["upload-expires"]))).toBe(
      fixture.family.clock.now().getTime() + 24 * 60 * 60 * 1000,
    );

    expect(await storedSha256(fixture, fileId)).toBe(sha256(bytes));
    expect(fixture.storage.files.getFile(fixture.family.familyId, fileId)).toMatchObject({
      name: "paragon.pdf",
      mediaType: "application/pdf",
      ownerMemberId: fixture.member.member.id,
      size: bytes.length,
    });
    const onDisk = await stat(join(fixture.storage.dataDir, "files", fileId));
    expect(onDisk.mode & 0o777).toBe(0o444);
  });
});

describe("resuming an upload", () => {
  it("goes on from the offset HEAD gives after a dropped connection and ends byte-identical", async () => {
    const fixture = await uploadsFixture();
    const port = await listen(fixture);
    const bytes = randomBytes(6 * MIB);
    const location = await startUpload(fixture, bytes.length);

    const dropped = realPatch(fixture, port, location, 0, bytes.length);
    dropped.on("error", () => undefined);
    for (let sent = 0; sent < 2 * MIB; sent += 64 * 1024) {
      dropped.write(bytes.subarray(sent, sent + 64 * 1024));
    }
    await until(async () => (await offsetOf(fixture, location)) > 0);
    dropped.destroy();

    let offset = -1;
    await until(async () => {
      const previous = offset;
      offset = await offsetOf(fixture, location);
      await sleep(50);
      return offset === previous;
    });
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThan(bytes.length);

    const wrong = await patch(fixture, location, offset + 1, bytes.subarray(offset + 1));
    expect(wrong.statusCode).toBe(409);
    expect(wrong.json()).toMatchObject({ type: problemTypes.uploadOffsetMismatch });

    const rest = await patch(fixture, location, offset, bytes.subarray(offset));
    expect(rest.statusCode).toBe(204);
    const fileId = String(rest.headers["upload-file-id"]);
    expect(await storedSha256(fixture, fileId)).toBe(sha256(bytes));
  });

  it("lets one PATCH at a time write, even when two wait for the same running one to end", async () => {
    const fixture = await uploadsFixture();
    const { familyId, clock } = fixture.family;
    const memberId = fixture.member.member.id;
    const uploads = new TusUploads({
      files: fixture.storage.files,
      records: new UploadRecords(fixture.database.db, familyId),
      settings: fixture.settings,
      freeSpace: fixture.freeSpace,
      freeSpaceWatch: { check: () => Promise.resolve() },
      clock,
      creationLimiter: new RateLimiter([UPLOAD_CREATION_LIMIT], clock),
      familyId,
      logger: silentLogger,
    });
    // Counts the appends writing at once, and keeps the first from ending until the others wait.
    const appendIncoming = fixture.storage.files.appendIncoming.bind(fixture.storage.files);
    const firstMayEnd = Promise.withResolvers<void>();
    let calls = 0;
    let writing = 0;
    let mostWriting = 0;
    vi.spyOn(fixture.storage.files, "appendIncoming").mockImplementation(async (...args) => {
      const isFirst = calls === 0;
      calls += 1;
      writing += 1;
      mostWriting = Math.max(mostWriting, writing);
      try {
        return await appendIncoming(...args);
      } finally {
        writing -= 1;
        if (isFirst) await firstMayEnd.promise;
      }
    });
    const { location } = await uploads.create(memberId, 4, undefined);
    const uploadId = location.split("/").at(-1) ?? "";
    const appendStalled = () => {
      const body = new Readable({ read: () => undefined });
      const outcome = uploads
        .append(memberId, uploadId, { offset: 0, contentLength: undefined, body })
        .then(
          (status) => status,
          () => "ended" as const,
        );
      return { body, outcome };
    };

    const first = appendStalled();
    await until(async () => writing === 1);
    const later = [appendStalled(), appendStalled()];
    await until(async () => first.body.destroyed);
    // Both wait for the first to end.
    await sleep(20);
    firstMayEnd.resolve();
    expect(await first.outcome).toBe("ended");

    await until(async () => later.some(({ body }) => body.destroyed), 1_000);
    const goingOn = later.find(({ body }) => !body.destroyed);
    goingOn?.body.push(randomBytes(4));
    goingOn?.body.push(null);
    const outcomes = await Promise.all(later.map(async ({ outcome }) => outcome));
    expect(outcomes.filter((outcome) => outcome === "ended")).toHaveLength(1);
    expect(outcomes.find((outcome) => outcome !== "ended")?.fileId).toBeDefined();
    expect(mostWriting).toBe(1);
  });
});

describe("the size limit", () => {
  it("refuses an upload declaring more than the limit, as changed, on the next upload", async () => {
    const fixture = await uploadsFixture();

    const overDefault = await createUpload(fixture, DEFAULT_FILE_SETTINGS.sizeLimitBytes + 1);
    expect(overDefault.statusCode).toBe(413);
    expect(overDefault.json()).toMatchObject({
      type: problemTypes.uploadTooLarge,
      detail: "Files can be at most 100 MB.",
    });
    expect(overDefault.headers["tus-max-size"]).toBe(String(DEFAULT_FILE_SETTINGS.sizeLimitBytes));
    expect(overDefault.headers["tus-resumable"]).toBe("1.0.0");
    expect((await createUpload(fixture, 2 * MIB)).statusCode).toBe(201);

    fixture.settings.change({ sizeLimitBytes: MIB }, fixture.member.member.id);

    const overChanged = await createUpload(fixture, 2 * MIB);
    expect(overChanged.statusCode).toBe(413);
    expect(overChanged.json()).toMatchObject({ detail: "Files can be at most 1 MB." });
    expect(overChanged.headers["tus-max-size"]).toBe(String(MIB));
  });

  it("refuses and discards an upload sent more bytes than it declared", async () => {
    const fixture = await uploadsFixture();
    const declared = await startUpload(fixture, 10);
    const incomingId = incomingIdOf(fixture.database, declared) ?? "";

    const response = await patch(fixture, declared, 0, randomBytes(20));

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ type: problemTypes.uploadTooLarge });
    expect((await head(fixture, declared)).statusCode).toBe(404);
    expect(await fixture.storage.files.incomingSize(incomingId)).toBeUndefined();
  });

  it("refuses and discards an upload whose body runs past its length with no Content-Length", async () => {
    const fixture = await uploadsFixture();
    const port = await listen(fixture);
    const location = await startUpload(fixture, 64 * 1024);
    const incomingId = incomingIdOf(fixture.database, location) ?? "";

    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(
        {
          host: "127.0.0.1",
          port,
          method: "PATCH",
          path: location,
          headers: {
            ...tusHeaders(fixture.member),
            "content-type": CHUNK_MEDIA_TYPE,
            "upload-offset": "0",
            "transfer-encoding": "chunked",
          },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      );
      request.on("error", reject);
      request.end(randomBytes(128 * 1024));
    });

    expect(status).toBe(413);
    expect((await head(fixture, location)).statusCode).toBe(404);
    expect(await fixture.storage.files.incomingSize(incomingId)).toBeUndefined();
  });
});

describe("the free-space reserve", () => {
  it("refuses creating or appending when the upload would take free space under the reserve", async () => {
    const fixture = await uploadsFixture();
    const reserve = DEFAULT_FILE_SETTINGS.freeSpaceReserveBytes;
    fixture.freeSpace.bytes = reserve + 1000;

    const tooBig = await createUpload(fixture, 1001);
    expect(tooBig.statusCode).toBe(507);
    expect(tooBig.json()).toMatchObject({ type: problemTypes.storageNearlyFull });

    const location = await startUpload(fixture, 1000);
    expect((await patch(fixture, location, 0, randomBytes(400))).statusCode).toBe(204);

    fixture.freeSpace.bytes = reserve + 599;
    const refused = await patch(fixture, location, 400, randomBytes(600));
    expect(refused.statusCode).toBe(507);
    expect(await offsetOf(fixture, location)).toBe(400);

    fixture.freeSpace.bytes = reserve + 600;
    expect((await patch(fixture, location, 400, randomBytes(600))).statusCode).toBe(204);
  });
});

describe("who may upload", () => {
  it("refuses a signed-out caller, another member's upload, another tus version and another body type", async () => {
    const fixture = await uploadsFixture();
    const location = await startUpload(fixture, 10);
    const other = await fixture.family.makeSignedInMember({ role: "child" });

    const signedOut = await fixture.family.app.inject({
      method: "POST",
      url: "/api/v1/uploads",
      headers: { ...tusHeaders(undefined), "upload-length": "10" },
    });
    expect(signedOut.statusCode).toBe(401);
    expect(signedOut.headers["tus-resumable"]).toBe("1.0.0");

    expect((await head(fixture, location, other)).statusCode).toBe(404);
    expect((await patch(fixture, location, 0, randomBytes(10), other)).statusCode).toBe(404);
    const otherCancel = await fixture.family.app.inject({
      method: "DELETE",
      url: location,
      headers: tusHeaders(other),
    });
    expect(otherCancel.statusCode).toBe(404);
    expect(await offsetOf(fixture, location)).toBe(0);

    const oldTus = await fixture.family.app.inject({
      method: "HEAD",
      url: location,
      headers: { ...tusHeaders(fixture.member), "tus-resumable": "0.2.2" },
    });
    expect(oldTus.statusCode).toBe(412);
    expect(oldTus.headers["tus-version"]).toBe("1.0.0");
    expect(oldTus.headers["tus-resumable"]).toBe("1.0.0");

    const json = await fixture.family.app.inject({
      method: "PATCH",
      url: location,
      headers: { ...tusHeaders(fixture.member), "upload-offset": "0" },
      payload: { bytes: "no" },
    });
    expect(json.statusCode).toBe(415);
    expect(json.json()).toMatchObject({ type: problemTypes.unsupportedMediaType });
  });
});

describe("forgetting uploads", () => {
  it("forgets unfinished uploads when another app starts on the same database", async () => {
    const fixture = await uploadsFixture();
    const location = await startUpload(fixture, 10);

    const restarted = await buildTestApp({
      database: fixture.database,
      files: fixture.storage.files,
      clock: fixture.family.clock,
      freeSpace: fixture.freeSpace,
    });
    cleanups.push(async () => restarted.close());

    const response = await restarted.app.inject({
      method: "HEAD",
      url: location,
      headers: tusHeaders(fixture.member),
    });
    expect(response.statusCode).toBe(404);
  });

  it("sweeps uploads 24 hours after their start, deleting the files no module claimed", async () => {
    const fixture = await uploadsFixture();
    const { familyId, clock } = fixture.family;
    const unfinished = await startUpload(fixture, 10);
    expect((await patch(fixture, unfinished, 0, randomBytes(4))).statusCode).toBe(204);
    const incomingId = incomingIdOf(fixture.database, unfinished) ?? "";
    const finishUpload = async (): Promise<{ location: string; fileId: string }> => {
      const location = await startUpload(fixture, 4);
      const response = await patch(fixture, location, 0, randomBytes(4));
      return { location, fileId: String(response.headers["upload-file-id"]) };
    };
    const unclaimed = await finishUpload();
    const claimed = await finishUpload();
    const claim = new UploadClaims(clock);
    expect(
      fixture.database.db.transaction((tx) =>
        claim.claim(tx, {
          familyId,
          memberId: fixture.member.member.id,
          fileIds: [claimed.fileId],
        }),
      ),
    ).toMatchObject({ claimed: true });
    const lazily = await startUpload(fixture, 10);
    const lazilyFinished = await finishUpload();

    fixture.family.clock.advance({ minutes: 25 * 60 });
    expect((await head(fixture, lazily)).statusCode).toBe(410);
    expect((await head(fixture, lazily)).statusCode).toBe(404);
    expect((await head(fixture, lazilyFinished.location)).statusCode).toBe(410);
    expect(fixture.storage.files.getFile(familyId, lazilyFinished.fileId)).toBeUndefined();

    await new TusUploads({
      files: fixture.storage.files,
      records: new UploadRecords(fixture.database.db, familyId),
      settings: fixture.settings,
      freeSpace: fixture.freeSpace,
      freeSpaceWatch: { check: () => Promise.resolve() },
      clock,
      creationLimiter: new RateLimiter([UPLOAD_CREATION_LIMIT], clock),
      familyId,
      logger: silentLogger,
    }).sweepExpired();

    expect((await head(fixture, unfinished)).statusCode).toBe(404);
    expect(await fixture.storage.files.incomingSize(incomingId)).toBeUndefined();
    expect((await head(fixture, unclaimed.location)).statusCode).toBe(404);
    expect(fixture.storage.files.getFile(familyId, unclaimed.fileId)).toBeUndefined();
    expect(await isFileOnDisk(fixture.storage.dataDir, unclaimed.fileId)).toBe(false);
    expect(await isFileOnDisk(fixture.storage.dataDir, lazilyFinished.fileId)).toBe(false);
    expect(fixture.storage.files.getFile(familyId, claimed.fileId)).toBeDefined();
    expect(await isFileOnDisk(fixture.storage.dataDir, claimed.fileId)).toBe(true);
  });

  it("cancels an unfinished upload with its bytes, and a finished one without its file", async () => {
    const fixture = await uploadsFixture();
    const unfinished = await startUpload(fixture, 10);
    expect((await patch(fixture, unfinished, 0, randomBytes(4))).statusCode).toBe(204);
    const incomingId = incomingIdOf(fixture.database, unfinished) ?? "";
    const finished = await startUpload(fixture, 4);
    const fileId = String(
      (await patch(fixture, finished, 0, randomBytes(4))).headers["upload-file-id"],
    );

    for (const location of [unfinished, finished]) {
      const response = await fixture.family.app.inject({
        method: "DELETE",
        url: location,
        headers: tusHeaders(fixture.member),
      });
      expect(response.statusCode).toBe(204);
      expect((await head(fixture, location)).statusCode).toBe(404);
    }
    expect(await fixture.storage.files.incomingSize(incomingId)).toBeUndefined();
    expect(fixture.storage.files.getFile(fixture.family.familyId, fileId)).toBeDefined();
  });
});

describe("memory", () => {
  it("streams a 256 MiB upload without holding it in memory", { timeout: 60_000 }, async () => {
    const fixture = await uploadsFixture();
    fixture.settings.change({ sizeLimitBytes: 300 * MIB }, fixture.member.member.id);
    const port = await listen(fixture);
    const length = 256 * MIB;
    const location = await startUpload(fixture, length);

    const sampler = new MemorySampler();
    for (let count = 0; count < 9; count += 1) {
      sampler.sample();
      await sleep(25);
    }
    const baseline = {
      arrayBuffers: median(sampler.samples.map((usage) => usage.arrayBuffers)),
      rss: median(sampler.samples.map((usage) => usage.rss)),
    };
    sampler.start();

    const request = realPatch(fixture, port, location, 0, length);
    // A test that fails or times out mid-upload leaves the sampler collecting and the request
    // open, which the app's close would wait for; ending both first lets the cleanup finish.
    cleanups.push(async () => {
      sampler.stop();
      request.destroy();
    });
    const answered = new Promise<{ status: number | undefined; fileId: unknown }>(
      (resolve, reject) => {
        request.on("response", (response) => {
          response.resume();
          resolve({ status: response.statusCode, fileId: response.headers["upload-file-id"] });
        });
        request.on("error", reject);
      },
    );
    await pipeline(repeatedBytes(length), request);
    const { status, fileId } = await answered;
    sampler.stop();

    expect(status).toBe(204);
    expect(fixture.storage.files.getFile(fixture.family.familyId, String(fileId))?.size).toBe(
      length,
    );
    const peak = (key: "arrayBuffers" | "rss"): number =>
      Math.max(...sampler.samples.map((usage) => usage[key])) - baseline[key];
    expect(peak("arrayBuffers")).toBeLessThan(48 * MIB);
    expect(peak("rss")).toBeLessThan(96 * MIB);
  });
});

interface MemoryUsageSample {
  readonly arrayBuffers: number;
  readonly rss: number;
}

/**
 * Samples the process's memory, each time after a full garbage collection: each socket read is
 * a fresh buffer, and V8 lets about 64 MB of them pile up before it collects them, so collecting
 * first measures what the server holds, not what it threw away. It collects twice, as V8 frees
 * the buffers on another thread after a collection, late when the CPU is busy, and the next
 * collection waits for that.
 *
 * A full collection stops the event loop the server shares, and on a busy shared CPU, such as a
 * CI runner's, it takes far longer than the 25 ms between samples. Sampling on a fixed timer
 * then leaves the upload almost no time at all, so once started the sampler waits twice as long
 * as its last sample took before the next: the collections take at most a third of the loop.
 */
class MemorySampler {
  static readonly #shortestGapMs = 25;
  readonly samples: MemoryUsageSample[] = [];
  readonly #collectGarbage = garbageCollector();
  #next: NodeJS.Timeout | undefined;

  /** Takes one sample and answers how long it took, in milliseconds. */
  sample(): number {
    const startedAt = performance.now();
    this.#collectGarbage();
    this.#collectGarbage();
    const { arrayBuffers, rss } = process.memoryUsage();
    this.samples.push({ arrayBuffers, rss });
    return performance.now() - startedAt;
  }

  start(): void {
    const sampleAndWait = (): void => {
      const tookMs = this.sample();
      this.#next = setTimeout(sampleAndWait, Math.max(MemorySampler.#shortestGapMs, 2 * tookMs));
    };
    sampleAndWait();
  }

  stop(): void {
    clearTimeout(this.#next);
    this.#next = undefined;
  }
}

/** V8's full garbage collection, which Node hides unless asked for with `--expose-gc`. */
function garbageCollector(): () => void {
  setFlagsFromString("--expose-gc");
  const gc: unknown = runInNewContext("gc");
  if (typeof gc !== "function") throw new Error("V8 gave no garbage collector");
  return () => {
    gc();
  };
}

/** `length` bytes from one reused 64 KiB buffer, sent only as fast as the reader takes them. */
function repeatedBytes(length: number): Readable {
  const chunk = randomBytes(64 * 1024);
  let left = length;
  return new Readable({
    read() {
      if (left === 0) {
        this.push(null);
        return;
      }
      const size = Math.min(left, chunk.length);
      left -= size;
      this.push(size === chunk.length ? chunk : chunk.subarray(0, size));
    },
  });
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
