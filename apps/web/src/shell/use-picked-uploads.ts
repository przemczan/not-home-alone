import { problemTypes } from "@nothomealone/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { startUpload, UploadAborted, UploadProblem } from "../api/uploads.ts";

/** How many files upload at once; the others wait their turn. */
const UPLOADS_AT_ONCE = 2;

/** Why an upload failed, which picks the words its row shows. */
export type UploadFailure =
  | { readonly kind: "too-large"; readonly limitBytes: number | undefined }
  | { readonly kind: "storage-full" }
  | { readonly kind: "failed" };

/** One file picked, and where its upload stands. */
export interface PickedUpload {
  readonly id: string;
  readonly file: File;
  readonly state: "queued" | "uploading" | "done" | "failed";
  readonly bytesSent: number;
  /** The stored file's id, once the upload finished. */
  readonly fileId: string | undefined;
  readonly failure: UploadFailure | undefined;
}

function failureOf(error: unknown): UploadFailure {
  if (error instanceof UploadProblem) {
    if (error.problem.type === problemTypes.uploadTooLarge) {
      return { kind: "too-large", limitBytes: error.maxSizeBytes };
    }
    if (error.problem.type === problemTypes.storageNearlyFull) return { kind: "storage-full" };
  }
  return { kind: "failed" };
}

/**
 * The files a member picks for something not sent yet, such as a chat message or a document. Each
 * starts uploading as soon as it is added, two at a time, the others waiting. A file can be
 * cancelled while it uploads, removed once it finished or failed, and retried after a failure.
 */
export function usePickedUploads() {
  const [uploads, setUploads] = useState<readonly PickedUpload[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const nextId = useRef(0);

  const update = useCallback((id: string, change: Partial<PickedUpload>) => {
    setUploads((list) =>
      list.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)),
    );
  }, []);

  const start = useCallback(
    async (upload: PickedUpload) => {
      const controller = new AbortController();
      controllers.current.set(upload.id, controller);
      try {
        const fileId = await startUpload(upload.file, {
          signal: controller.signal,
          onProgress: (bytesSent) => {
            update(upload.id, { bytesSent });
          },
        });
        update(upload.id, { state: "done", fileId, bytesSent: upload.file.size });
      } catch (error) {
        if (!(error instanceof UploadAborted)) {
          update(upload.id, { state: "failed", failure: failureOf(error) });
        }
      } finally {
        if (controllers.current.get(upload.id) === controller) {
          controllers.current.delete(upload.id);
        }
      }
    },
    [update],
  );

  // Starts the waiting files while fewer than two upload.
  useEffect(() => {
    const running = uploads.filter((upload) => upload.state === "uploading").length;
    const next = uploads
      .filter((upload) => upload.state === "queued" && !controllers.current.has(upload.id))
      .slice(0, Math.max(0, UPLOADS_AT_ONCE - running));
    if (next.length === 0) return;
    const ids = new Set(next.map((upload) => upload.id));
    setUploads((list) =>
      list.map((upload) => (ids.has(upload.id) ? { ...upload, state: "uploading" } : upload)),
    );
    for (const upload of next) void start(upload);
  }, [uploads, start]);

  // Leaving the screen stops what still uploads; the server drops it.
  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running.values()) controller.abort();
      running.clear();
    };
  }, []);

  /** Adds the files in their order; answers their uploads' ids. */
  function add(files: readonly File[]): readonly string[] {
    const added = files.map((file): PickedUpload => ({
      id: `upload-${String((nextId.current += 1))}`,
      file,
      state: "queued",
      bytesSent: 0,
      fileId: undefined,
      failure: undefined,
    }));
    if (added.length > 0) setUploads((list) => [...list, ...added]);
    return added.map((upload) => upload.id);
  }

  /** Cancels a file's upload, or takes a finished or failed one off. */
  function remove(id: string) {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setUploads((list) => list.filter((upload) => upload.id !== id));
  }

  /** Uploads a failed file again, in its turn. */
  function retry(id: string) {
    update(id, { state: "queued", bytesSent: 0, failure: undefined });
  }

  /** Takes every file off. */
  function clear() {
    for (const controller of controllers.current.values()) controller.abort();
    controllers.current.clear();
    setUploads([]);
  }

  return { uploads, add, remove, retry, clear };
}
