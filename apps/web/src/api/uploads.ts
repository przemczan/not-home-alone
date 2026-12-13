import { TUS_VERSION, UPLOAD_CHUNK_MEDIA_TYPE, UPLOADS_PATH } from "@nothomealone/contracts";
import { requestHeader, ServerUnreachable, toProblem } from "./client.ts";

/** A tus metadata value: the text's UTF-8 bytes in base64. */
function base64Of(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Sends one request of the upload; a failed one throws as `callRoute` would. */
async function send(url: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Tus-Resumable", TUS_VERSION);
  headers.set(requestHeader.name, requestHeader.value);
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch (error) {
    throw new ServerUnreachable({ cause: error });
  }
  if (!response.ok) throw await toProblem(response);
  return response;
}

/**
 * Uploads a whole file over tus 1.0.0 (contracts' uploads.ts): one POST creates the upload, one
 * PATCH sends every byte. Answers the stored file's id, which other routes refer to. A small file,
 * such as a photo, needs no resuming, so a failed upload is simply started again.
 */
export async function uploadFile(file: File): Promise<string> {
  const metadata = [`filename ${base64Of(file.name)}`];
  if (file.type !== "") metadata.push(`filetype ${base64Of(file.type)}`);
  const created = await send(UPLOADS_PATH, {
    method: "POST",
    headers: { "Upload-Length": String(file.size), "Upload-Metadata": metadata.join(",") },
  });
  const location = created.headers.get("Location");
  if (location === null) throw new Error("The server answered no upload location.");

  const finished = await send(location, {
    method: "PATCH",
    headers: { "Upload-Offset": "0", "Content-Type": UPLOAD_CHUNK_MEDIA_TYPE },
    body: file,
  });
  const fileId = finished.headers.get("Upload-File-Id");
  if (fileId === null) throw new Error("The server answered no file for the upload.");
  return fileId;
}
