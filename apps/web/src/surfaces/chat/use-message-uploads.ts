import { MESSAGE_FILES_MAX } from "@nothomealone/contracts";
import type { UploadQueueItem } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatSize } from "../../shell/units.ts";
import { usePickedUploads, type PickedUpload } from "../../shell/use-picked-uploads.ts";

/**
 * The files picked for the next message; a message keeps the first ten and says when more were
 * picked. The message is ready to send once every file has finished, and `fileIds` lists the
 * stored files in the order they were picked.
 */
export function useMessageUploads() {
  const { t, i18n } = useTranslation("chat");
  const { uploads, ...queue } = usePickedUploads();
  const [tooMany, setTooMany] = useState(false);

  /** Adds picked or dropped files, keeping only as many as the message still takes. */
  function add(files: readonly File[]) {
    const room = Math.max(0, MESSAGE_FILES_MAX - uploads.length);
    setTooMany(files.length > room);
    queue.add(files.slice(0, room));
  }

  /** Cancels a file's upload, or takes a finished or failed one off the message. */
  function remove(id: string) {
    queue.remove(id);
    setTooMany(false);
  }

  /** Takes every file off, as after the message is sent. */
  function clear() {
    queue.clear();
    setTooMany(false);
  }

  function errorOf(upload: PickedUpload): string | undefined {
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
    retry: queue.retry,
    clear,
  };
}
