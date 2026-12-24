import { DOCUMENT_FILES_MAX, type DocumentFile } from "@nothomealone/contracts";
import { useState } from "react";
import { usePickedUploads, type PickedUpload } from "../../shell/use-picked-uploads.ts";

/** A file of the form, in the order the document will show it. */
export type DocumentFileEntry =
  /** One the document has now; a removed one is deleted for good when the form is saved. */
  | {
      readonly kind: "stored";
      readonly id: string;
      readonly file: DocumentFile;
      readonly removed: boolean;
    }
  | { readonly kind: "upload"; readonly id: string; readonly upload: PickedUpload }
  /** One that is no photo or PDF the server reads; it is named, and never sent with the form. */
  | { readonly kind: "refused"; readonly id: string; readonly name: string };

type Slot =
  Exclude<DocumentFileEntry, { kind: "upload" }> | { readonly kind: "upload"; readonly id: string };

/** False for a file the browser already knows is neither; the server decides on the others. */
function mayBeSupported(file: File): boolean {
  return file.type === "" || file.type === "application/pdf" || file.type.startsWith("image/");
}

/** One too large was never stored, so it holds back nothing. */
function isTooLarge(upload: PickedUpload): boolean {
  return upload.failure?.kind === "too-large";
}

/**
 * The files of a document's form: those it has now, then those picked, which upload at once
 * (`usePickedUploads`), in an order the member can change. The form is ready to save once every
 * upload has finished or been removed.
 */
export function useDocumentFiles(stored: readonly DocumentFile[] = []) {
  const queue = usePickedUploads();
  const [slots, setSlots] = useState<readonly Slot[]>(() => stored.map(storedSlot));
  const [tooMany, setTooMany] = useState(false);
  const [changed, setChanged] = useState(false);

  const entries = slots.flatMap((slot): DocumentFileEntry[] => {
    if (slot.kind !== "upload") return [slot];
    const upload = queue.uploads.find((candidate) => candidate.id === slot.id);
    return upload === undefined ? [] : [{ ...slot, upload }];
  });
  /** Those the document will have: neither removed, refused nor too large. */
  const kept = entries.filter(
    (entry) =>
      (entry.kind === "stored" && !entry.removed) ||
      (entry.kind === "upload" && !isTooLarge(entry.upload)),
  );
  const uploading = kept.flatMap((entry) => (entry.kind === "upload" ? [entry.upload] : []));

  /** Adds picked or dropped files, keeping only as many as the document still takes. */
  function add(files: readonly File[]) {
    const supported = files.filter(mayBeSupported);
    const room = Math.max(0, DOCUMENT_FILES_MAX - kept.length);
    setTooMany(supported.length > room);
    const uploads = queue.add(supported.slice(0, room));
    const refused = files.filter((file) => !mayBeSupported(file));
    setSlots((list) => [
      ...list,
      ...uploads.map((id): Slot => ({ kind: "upload", id })),
      ...refused.map((file): Slot => ({
        kind: "refused",
        id: `refused-${crypto.randomUUID()}`,
        name: file.name,
      })),
    ]);
    if (uploads.length > 0) setChanged(true);
  }

  /** Marks a stored file to be deleted when the form is saved, or takes a picked one off. */
  function remove(id: string) {
    setTooMany(false);
    const slot = slots.find((candidate) => candidate.id === id);
    if (slot?.kind === "stored") {
      setSlots((list) =>
        list.map((other) => (other === slot ? { ...slot, removed: true } : other)),
      );
      setChanged(true);
      return;
    }
    if (slot?.kind === "upload") queue.remove(id);
    setSlots((list) => list.filter((other) => other.id !== id));
  }

  /** Keeps a stored file marked to be deleted after all, while the document has room for it. */
  function keep(id: string) {
    if (kept.length >= DOCUMENT_FILES_MAX) {
      setTooMany(true);
      return;
    }
    setSlots((list) =>
      list.map((slot) =>
        slot.id === id && slot.kind === "stored" ? { ...slot, removed: false } : slot,
      ),
    );
  }

  /** Moves a file one place up (-1) or down (1). */
  function move(id: string, by: -1 | 1) {
    setSlots((list) => {
      const from = list.findIndex((slot) => slot.id === id);
      const moved = list[from];
      const other = list[from + by];
      if (moved === undefined || other === undefined) return list;
      return list.map((slot) => (slot === moved ? other : slot === other ? moved : slot));
    });
    setChanged(true);
  }

  /** The server can't read this stored upload as a photo or a PDF: names it, and takes it off. */
  function refuse(fileId: string) {
    const upload = queue.uploads.find((candidate) => candidate.fileId === fileId);
    if (upload === undefined) return;
    queue.remove(upload.id);
    setSlots((list) =>
      list.map((slot) =>
        slot.id === upload.id ? { kind: "refused", id: slot.id, name: upload.file.name } : slot,
      ),
    );
  }

  /**
   * Follows a document saved meanwhile, whose files were `started`. Files the member left alone
   * become the saved ones, in their order. Otherwise those gone since leave the form, and those
   * added join it after the rest, as a file a save leaves out is deleted for good.
   */
  function rebase(started: readonly DocumentFile[], saved: readonly DocumentFile[]) {
    setSlots((list) => {
      const untouched =
        list.length === started.length &&
        list.every(
          (slot, index) =>
            slot.kind === "stored" && !slot.removed && slot.id === started[index]?.id,
        );
      if (untouched) return saved.map(storedSlot);
      const still = list.filter(
        (slot) => slot.kind !== "stored" || saved.some((file) => file.id === slot.id),
      );
      const added = saved.filter((file) => !list.some((slot) => slot.id === file.id));
      return [...still, ...added.map(storedSlot)];
    });
  }

  return {
    entries,
    /** The files to save the document with, by their stored ids, in their order. */
    fileIds: kept.flatMap((entry) =>
      entry.kind === "stored"
        ? [entry.id]
        : entry.kind === "upload" && entry.upload.fileId !== undefined
          ? [entry.upload.fileId]
          : [],
    ),
    /** How many the document will have. */
    count: kept.length,
    /** How many still upload or wait to. */
    sending: uploading.filter((upload) => upload.state === "queued" || upload.state === "uploading")
      .length,
    /** True once every upload has finished. */
    ready: uploading.every((upload) => upload.state === "done"),
    /** How many of the document's files saving deletes for good. */
    removedCount: entries.filter((entry) => entry.kind === "stored" && entry.removed).length,
    /** True once the member added, removed or moved a file. */
    changed,
    /** True when more files were picked, or joined from a newer save, than the document takes. */
    tooMany: tooMany || kept.length > DOCUMENT_FILES_MAX,
    add,
    remove,
    keep,
    move,
    refuse,
    rebase,
    retry: queue.retry,
  };
}

export type DocumentFiles = ReturnType<typeof useDocumentFiles>;

function storedSlot(file: DocumentFile): Slot {
  return { kind: "stored", id: file.id, file, removed: false };
}
