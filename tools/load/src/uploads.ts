// Uploads a file over tus 1.0.0 as the web app does (apps/web/src/api/uploads.ts): one POST
// creates the upload, PATCHes of 4 MiB at most send its bytes, and the last answers the stored
// file's id in `Upload-File-Id`. A file is read a chunk at a time, so a large sample never sits in
// memory whole.
import { open } from "node:fs/promises";
import { TUS_VERSION, UPLOAD_CHUNK_MEDIA_TYPE, UPLOADS_PATH } from "@nothomealone/contracts";
import { ApiError, type ApiSession, type Request } from "./api.ts";

/** The web app's chunk size, `UPLOAD_CHUNK_MAX_BYTES`. */
const CHUNK_BYTES = 4 * 1024 * 1024;

export interface UploadedFile {
  readonly path: string;
  /** The name the server keeps, as the uploader gave it. */
  readonly name: string;
  readonly mediaType: string;
}

/** A tus metadata value: the text's UTF-8 bytes in base64. */
function base64Of(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

async function sendTus(session: ApiSession, path: string, request: Request): Promise<Response> {
  const response = await session.send(path, {
    ...request,
    headers: { "tus-resumable": TUS_VERSION, ...request.headers },
  });
  if (!response.ok) {
    throw new ApiError(
      response.status,
      `${request.method} ${path} answered ${String(response.status)}: ${await response.text()}`,
    );
  }
  return response;
}

async function createUpload(
  session: ApiSession,
  file: UploadedFile,
  size: number,
): Promise<string> {
  const created = await sendTus(session, UPLOADS_PATH, {
    method: "POST",
    headers: {
      "upload-length": String(size),
      "upload-metadata": `filename ${base64Of(file.name)},filetype ${base64Of(file.mediaType)}`,
    },
  });
  const location = created.headers.get("location");
  if (location === null) throw new Error(`The server answered no upload location for ${file.name}`);
  return location;
}

/** Uploads the file and answers the stored file's id, which a message's `fileIds` refers to. */
export async function uploadFile(session: ApiSession, file: UploadedFile): Promise<string> {
  const handle = await open(file.path, "r");
  try {
    const { size } = await handle.stat();
    const location = await createUpload(session, file, size);
    const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, Math.max(size, 1)));
    let offset = 0;
    for (;;) {
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, offset);
      const response = await sendTus(session, location, {
        method: "PATCH",
        headers: { "upload-offset": String(offset), "content-type": UPLOAD_CHUNK_MEDIA_TYPE },
        body: chunk.subarray(0, bytesRead),
      });
      offset += bytesRead;
      const fileId = response.headers.get("upload-file-id");
      if (fileId !== null) return fileId;
      if (offset >= size) throw new Error(`The server answered no file for ${file.name}`);
    }
  } finally {
    await handle.close();
  }
}
