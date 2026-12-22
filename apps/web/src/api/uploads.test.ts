import { problemMediaType, problemTypes } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerUnreachable } from "./client.ts";
import {
  startUpload,
  UPLOAD_CHUNK_MAX_BYTES,
  UploadAborted,
  UploadProblem,
  uploadFile,
} from "./uploads.ts";

const FILE_ID = "8d2f3e4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a";
const LOCATION = "/api/v1/uploads/up-1";

interface Request {
  readonly method: string;
  readonly url: string;
  readonly headers: Headers;
  readonly size: number | undefined;
}

type Answer = (request: Request) => Response | Promise<Response>;

/** Stands in for the tus server: each request answered by the next answer of its method. */
function stubTus(answers: Readonly<Record<string, Answer[]>>) {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const request: Request = {
      method,
      url,
      headers: new Headers(init.headers),
      size: init.body instanceof Blob ? init.body.size : undefined,
    };
    requests.push(request);
    const answer = answers[method]?.shift();
    if (answer === undefined) throw new Error(`No answer for ${method} ${url}`);
    return answer(request);
  });
  return requests;
}

const created: Answer = () => new Response(null, { status: 201, headers: { Location: LOCATION } });

/** Stores the chunk: the new offset is where it started plus its size. */
const stored =
  (total: number): Answer =>
  ({ headers, size }) => {
    const offset = Number(headers.get("Upload-Offset")) + (size ?? 0);
    return new Response(null, {
      status: 204,
      headers: {
        "Upload-Offset": String(offset),
        ...(offset === total ? { "Upload-File-Id": FILE_ID } : {}),
      },
    });
  };

const networkError: Answer = () => Promise.reject(new TypeError("Failed to fetch"));

function fileOf(size: number, name = "film.mp4", type = "video/mp4"): File {
  return new File([new Uint8Array(size)], name, { type });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("startUpload", () => {
  it("creates the upload with its name and type, then sends chunks of 4 MiB at most", async () => {
    const size = UPLOAD_CHUNK_MAX_BYTES * 2 + 10;
    const requests = stubTus({
      POST: [created],
      PATCH: [stored(size), stored(size), stored(size)],
    });
    const progress: number[] = [];

    const fileId = await startUpload(fileOf(size, "Zdjęcie.mp4"), {
      onProgress: (sent) => progress.push(sent),
    });

    expect(fileId).toBe(FILE_ID);
    const [create, ...patches] = requests;
    expect(create?.method).toBe("POST");
    expect(create?.url).toBe("/api/v1/uploads");
    expect(create?.headers.get("Upload-Length")).toBe(String(size));
    expect(create?.headers.get("Tus-Resumable")).toBe("1.0.0");
    expect(create?.headers.get("X-NHA-Request")).toBe("1");
    const name = btoa(String.fromCharCode(...new TextEncoder().encode("Zdjęcie.mp4")));
    expect(create?.headers.get("Upload-Metadata")).toBe(
      `filename ${name},filetype ${btoa("video/mp4")}`,
    );
    expect(
      patches.map((patch) => [patch.url, patch.headers.get("Upload-Offset"), patch.size]),
    ).toEqual([
      [LOCATION, "0", UPLOAD_CHUNK_MAX_BYTES],
      [LOCATION, String(UPLOAD_CHUNK_MAX_BYTES), UPLOAD_CHUNK_MAX_BYTES],
      [LOCATION, String(UPLOAD_CHUNK_MAX_BYTES * 2), 10],
    ]);
    expect(patches[0]?.headers.get("Content-Type")).toBe("application/offset+octet-stream");
    expect(progress).toEqual([UPLOAD_CHUNK_MAX_BYTES, UPLOAD_CHUNK_MAX_BYTES * 2, size]);
  });

  it("asks where the upload stands after a network error and goes on from there", async () => {
    vi.useFakeTimers();
    const size = UPLOAD_CHUNK_MAX_BYTES + 100;
    const requests = stubTus({
      POST: [created],
      PATCH: [stored(size), networkError, stored(size)],
      // The server got 40 bytes of the second chunk before the connection dropped.
      HEAD: [
        () =>
          new Response(null, {
            status: 200,
            headers: { "Upload-Offset": String(UPLOAD_CHUNK_MAX_BYTES + 40) },
          }),
      ],
    });

    const upload = startUpload(fileOf(size));
    await vi.runAllTimersAsync();

    await expect(upload).resolves.toBe(FILE_ID);
    expect(
      requests.map((request) => [
        request.method,
        request.headers.get("Upload-Offset"),
        request.size,
      ]),
    ).toEqual([
      ["POST", null, undefined],
      ["PATCH", "0", UPLOAD_CHUNK_MAX_BYTES],
      ["PATCH", String(UPLOAD_CHUNK_MAX_BYTES), 100],
      ["HEAD", null, undefined],
      ["PATCH", String(UPLOAD_CHUNK_MAX_BYTES + 40), 60],
    ]);
  });

  it("gives up after three tries in a row that the network fails", async () => {
    vi.useFakeTimers();
    const requests = stubTus({
      POST: [created],
      PATCH: [networkError],
      HEAD: [networkError, networkError, networkError],
    });

    const failed = startUpload(fileOf(10)).catch((caught: unknown) => caught);
    await vi.runAllTimersAsync();
    expect(await failed).toBeInstanceOf(ServerUnreachable);
    expect(requests.map((request) => request.method)).toEqual([
      "POST",
      "PATCH",
      "HEAD",
      "HEAD",
      "HEAD",
    ]);
  });

  it("stops when aborted and asks the server to drop the upload", async () => {
    const controller = new AbortController();
    const requests = stubTus({
      POST: [created],
      // The chunk never arrives, as on a slow connection.
      PATCH: [() => new Promise<Response>(() => undefined)],
      DELETE: [() => new Response(null, { status: 204 })],
    });

    const upload = startUpload(fileOf(10), { signal: controller.signal });
    await vi.waitFor(() => {
      expect(requests.map((request) => request.method)).toEqual(["POST", "PATCH"]);
    });
    controller.abort();

    await expect(upload).rejects.toBeInstanceOf(UploadAborted);
    await vi.waitFor(() => {
      expect(requests.at(-1)?.method).toBe("DELETE");
    });
    expect(requests.at(-1)?.url).toBe(LOCATION);
    expect(requests.at(-1)?.headers.get("Tus-Resumable")).toBe("1.0.0");
  });

  it("leaves no listener on the signal once each request is answered", async () => {
    const { signal } = new AbortController();
    const listening = new Set<unknown>();
    vi.spyOn(signal, "addEventListener").mockImplementation((_type, listener) => {
      listening.add(listener);
    });
    vi.spyOn(signal, "removeEventListener").mockImplementation((_type, listener) => {
      listening.delete(listener);
    });
    const size = UPLOAD_CHUNK_MAX_BYTES + 10;
    stubTus({ POST: [created], PATCH: [stored(size), stored(size)] });

    await expect(startUpload(fileOf(size), { signal })).resolves.toBe(FILE_ID);
    expect(listening.size).toBe(0);
  });

  it("keeps the problem type and the server's size limit of a refusal", async () => {
    stubTus({
      POST: [
        () =>
          new Response(
            JSON.stringify({ type: problemTypes.uploadTooLarge, title: "Too large", status: 413 }),
            {
              status: 413,
              headers: { "content-type": problemMediaType, "Tus-Max-Size": "104857600" },
            },
          ),
      ],
    });

    const error = await startUpload(fileOf(10)).catch((caught: unknown) => caught);

    if (!(error instanceof UploadProblem)) throw new Error("Expected an UploadProblem.");
    expect(error.problem.type).toBe(problemTypes.uploadTooLarge);
    expect(error.maxSizeBytes).toBe(104_857_600);
  });

  it("fails a chunk refused for space without trying it again", async () => {
    const requests = stubTus({
      POST: [created],
      PATCH: [
        () =>
          new Response(
            JSON.stringify({ type: problemTypes.storageNearlyFull, title: "Full", status: 507 }),
            { status: 507, headers: { "content-type": problemMediaType } },
          ),
      ],
    });

    const error = await startUpload(fileOf(10)).catch((caught: unknown) => caught);

    if (!(error instanceof UploadProblem)) throw new Error("Expected an UploadProblem.");
    expect(error.problem.type).toBe(problemTypes.storageNearlyFull);
    expect(error.maxSizeBytes).toBeUndefined();
    expect(requests.map((request) => request.method)).toEqual(["POST", "PATCH"]);
  });
});

describe("uploadFile", () => {
  it("uploads a small file in one chunk", async () => {
    const requests = stubTus({ POST: [created], PATCH: [stored(4)] });

    await expect(uploadFile(fileOf(4, "me.png", "image/png"))).resolves.toBe(FILE_ID);
    expect(requests.map((request) => request.method)).toEqual(["POST", "PATCH"]);
  });
});
