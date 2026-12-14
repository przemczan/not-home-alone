import { MESSAGE_FILES_MAX, problemTypes } from "@nothomealone/contracts";
import type { UploadQueueItem } from "@nothomealone/design-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { startUpload, UploadAborted, UploadProblem } from "../../api/uploads.ts";
import { formatSize } from "../../shell/units.ts";

/** How many files upload at once; the others wait their turn. */
const UPLOADS_AT_ONCE = 2;

/** Why an upload failed, which picks the words its row shows. */
type UploadFailure =
  | { readonly kind: "too-large"; readonly limitBytes: number | undefined }
  | { readonly kind: "storage-full" }
  | { readonly kind: "failed" };

/** One file picked for the next message, and where its upload stands. */
interface MessageUpload {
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
 * The files picked for the next message. Each starts uploading as soon as it is added, two at a
 * time, the others waiting; a message keeps the first ten and says when more were picked. A file
 * can be cancelled while it uploads, removed once it finished or failed, and retried after a
 * failure. The message is ready to send once every file has finished, and `fileIds` lists the
 * stored files in the order they were picked.
 */
export function useMessageUploads() {
  const { t, i18n } = useTranslation("chat");
  const [uploads, setUploads] = useState<readonly MessageUpload[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const controllers = useRef(new Map<string, AbortController>());
  const nextId = useRef(0);

  const update = useCallback((id: string, change: Partial<MessageUpload>) => {
    setUploads((list) =>
      list.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)),
    );
  }, []);

  const start = useCallback(
    async (upload: MessageUpload) => {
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

  // Leaving the conversation stops what still uploads; the server drops it.
  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running.values()) controller.abort();
      running.clear();
    };
  }, []);

  /** Adds picked or dropped files, keeping only as many as the message still takes. */
  function add(files: readonly File[]) {
    const room = Math.max(0, MESSAGE_FILES_MAX - uploads.length);
    setTooMany(files.length > room);
    const added = files.slice(0, room).map((file): MessageUpload => ({
      id: `upload-${String((nextId.current += 1))}`,
      file,
      state: "queued",
      bytesSent: 0,
      fileId: undefined,
      failure: undefined,
    }));
    if (added.length > 0) setUploads((list) => [...list, ...added]);
  }

  /** Cancels a file's upload, or takes a finished or failed one off the message. */
  function remove(id: string) {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setUploads((list) => list.filter((upload) => upload.id !== id));
    setTooMany(false);
  }

  /** Uploads a failed file again, in its turn. */
  function retry(id: string) {
    update(id, { state: "queued", bytesSent: 0, failure: undefined });
  }

  /** Takes every file off, as after the message is sent. */
  function clear() {
    for (const controller of controllers.current.values()) controller.abort();
    controllers.current.clear();
    setUploads([]);
    setTooMany(false);
  }

  function errorOf(upload: MessageUpload): string | undefined {
    const { failure } = upload;
    if (failure === undefined) return undefined;
    const name = upload.file.name;
    switch (failure.kind) {
      case "too-large":
        return failure.limitBytes === undefined
          ? t("files.tooLargeNoLimit", { name })
          : t("files.tooLarge", { name, limit: formatSize(failure.limitBytes, i18n.language) });
      case "storage-full":
        return t("files.storageFull");
      case "failed":
        break;
    }
    return t("files.failed");
  }

  const items: UploadQueueItem[] = uploads.map((upload) => ({
    id: upload.id,
    name: upload.file.name,
    bytesSent: upload.bytesSent,
    bytesTotal: upload.file.size,
    state: upload.state,
    error: errorOf(upload),
  }));
  const fileIds = uploads.flatMap((upload) => (upload.fileId === undefined ? [] : [upload.fileId]));

  return {
    items,
    /** The stored files, in the order they were picked. */
    fileIds,
    /** True once every file has finished, or there is none. */
    ready: uploads.every((upload) => upload.state === "done"),
    /** True when more files were picked than the message takes. */
    tooMany,
    add,
    remove,
    retry,
    clear,
  };
}
