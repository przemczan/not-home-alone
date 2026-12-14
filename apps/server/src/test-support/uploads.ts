import { access } from "node:fs/promises";
import { join } from "node:path";
import { TUS_VERSION, UPLOAD_CHUNK_MEDIA_TYPE, UPLOADS_PATH } from "@nothomealone/contracts";
import type { FastifyInstance, LightMyRequestResponse as InjectResponse } from "fastify";
import { apiHeaders } from "./test-app.ts";

/** A file as a member picks it, to upload. */
export interface UploadSource {
  readonly name: string;
  readonly mediaType: string;
  readonly content: Buffer;
}

/** The headers of a tus request signed in as the member whose `cookie` header is given. */
export function tusHeaders(cookie: string): Record<string, string> {
  return { ...apiHeaders, "tus-resumable": TUS_VERSION, cookie };
}

/**
 * Starts a tus upload of `length` bytes named and typed as given (tus creation), and answers the
 * server's answer as is, so a test can read a refusal such as 413 with `Tus-Max-Size`.
 */
export async function createTusUpload(
  app: FastifyInstance,
  cookie: string,
  file: { readonly name: string; readonly mediaType: string; readonly length: number },
): Promise<InjectResponse> {
  return app.inject({
    method: "POST",
    url: UPLOADS_PATH,
    headers: {
      ...tusHeaders(cookie),
      "upload-length": String(file.length),
      "upload-metadata": `filename ${base64(file.name)},filetype ${base64(file.mediaType)}`,
    },
  });
}

/**
 * Uploads a whole file through the server's tus routes as the member, as the web app does:
 * creation, then PATCHes of at most `chunkBytes` (one when left out). Answers the stored file's id,
 * from the last PATCH's `Upload-File-Id`, which a module then claims; throws on any refusal.
 */
export async function uploadThroughTus(
  app: FastifyInstance,
  cookie: string,
  source: UploadSource,
  options: { readonly chunkBytes?: number } = {},
): Promise<string> {
  const created = await createTusUpload(app, cookie, { ...source, length: source.content.length });
  const location = created.headers["location"];
  if (created.statusCode !== 201 || typeof location !== "string") {
    throw new Error(`The upload was not created: ${String(created.statusCode)} ${created.body}`);
  }
  const chunkBytes = options.chunkBytes ?? Math.max(source.content.length, 1);
  let offset = 0;
  do {
    const chunk = source.content.subarray(offset, offset + chunkBytes);
    const response = await app.inject({
      method: "PATCH",
      url: location,
      headers: {
        ...tusHeaders(cookie),
        "content-type": UPLOAD_CHUNK_MEDIA_TYPE,
        "upload-offset": String(offset),
      },
      payload: chunk,
    });
    if (response.statusCode !== 204) {
      throw new Error(`A chunk was refused: ${String(response.statusCode)} ${response.body}`);
    }
    offset += chunk.length;
    const fileId = response.headers["upload-file-id"];
    if (typeof fileId === "string") return fileId;
  } while (offset < source.content.length);
  throw new Error("The upload ended without an Upload-File-Id");
}

/**
 * Whether the stored file is still on disk in the storage's data folder, such as a test app's
 * `dataDir`: its row may be gone while a snapshot hold keeps the file.
 */
export async function isFileOnDisk(dataDir: string, fileId: string): Promise<boolean> {
  try {
    await access(join(dataDir, "files", fileId));
    return true;
  } catch {
    return false;
  }
}

function base64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}
