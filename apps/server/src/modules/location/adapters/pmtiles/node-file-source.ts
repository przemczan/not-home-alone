import { open, type FileHandle } from "node:fs/promises";
import type { RangeResponse, Source } from "pmtiles";

/**
 * A local PMTiles file for the `pmtiles` reader, read by position through one file handle that
 * stays open until close(): a file swapped for a new one meanwhile is still read whole.
 */
export class NodeFileSource implements Source {
  readonly #path: string;
  readonly #handle: FileHandle;

  private constructor(path: string, handle: FileHandle) {
    this.#path = path;
    this.#handle = handle;
  }

  static async open(path: string): Promise<NodeFileSource> {
    return new NodeFileSource(path, await open(path, "r"));
  }

  getKey(): string {
    return this.#path;
  }

  /** Answers fewer bytes than asked past the file's end, as a range request would. */
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const data = new Uint8Array(length);
    let read = 0;
    while (read < length) {
      const { bytesRead } = await this.#handle.read(data, read, length - read, offset + read);
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    return { data: data.buffer.slice(0, read) };
  }

  async close(): Promise<void> {
    await this.#handle.close();
  }
}
