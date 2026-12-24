import { expect, type Page } from "@playwright/test";
import type { NewDocument } from "@nothomealone/contracts";
import { pdfFile, type PickedFile } from "./files.ts";
import { apiHeaders } from "./instance.ts";

const tusHeaders = { ...apiHeaders, "Tus-Resumable": "1.0.0" };

const base64 = (text: string) => Buffer.from(text).toString("base64");

/** Uploads a file whole through the API, as the page's member; answers the stored file's id. */
async function uploadFile(page: Page, file: PickedFile): Promise<string> {
  const created = await page.request.post("/api/v1/uploads", {
    headers: {
      ...tusHeaders,
      "Upload-Length": String(file.buffer.length),
      "Upload-Metadata": `filename ${base64(file.name)},filetype ${base64(file.mimeType)}`,
    },
  });
  expect(created.status(), "starting an upload").toBe(201);
  const sent = await page.request.patch(created.headers()["location"] ?? "", {
    headers: {
      ...tusHeaders,
      "Upload-Offset": "0",
      "Content-Type": "application/offset+octet-stream",
    },
    data: file.buffer,
  });
  expect(sent.status(), "sending the file").toBe(204);
  return sent.headers()["upload-file-id"] ?? "";
}

/** Adds a document with one PDF through the API, as the page's member; answers its id. */
export async function makeDocument(
  page: Page,
  document: Omit<NewDocument, "fileIds">,
): Promise<string> {
  const response = await page.request.post("/api/v1/documents", {
    headers: apiHeaders,
    data: { ...document, fileIds: [await uploadFile(page, pdfFile("scan.pdf"))] },
  });
  expect(response.status(), "adding a document").toBe(201);
  const body: unknown = await response.json();
  if (typeof body === "object" && body !== null && "id" in body && typeof body.id === "string") {
    return body.id;
  }
  throw new Error("The document added has no id");
}
