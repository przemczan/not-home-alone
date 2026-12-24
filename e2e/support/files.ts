import { readFile } from "node:fs/promises";

/** A file as Playwright picks it. */
export interface PickedFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

/** A one-page PDF with no content, enough to be a PDF. */
export function pdfFile(name: string): PickedFile {
  const text = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj",
    "trailer << /Root 1 0 R >>",
    "%%EOF",
    "",
  ].join("\n");
  return { name, mimeType: "application/pdf", buffer: Buffer.from(text) };
}

/** A phone's photo, turned by its EXIF and carrying its location (test-fixtures/media/README.md). */
export async function photoFile(name: string): Promise<PickedFile> {
  const fixture = new URL(
    "../../apps/server/test-fixtures/media/photo-orientation6-gps-icc.jpg",
    import.meta.url,
  );
  return { name, mimeType: "image/jpeg", buffer: await readFile(fixture) };
}
