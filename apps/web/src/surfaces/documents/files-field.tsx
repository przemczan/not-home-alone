import { DOCUMENT_FILES_MAX } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  DropZone,
  Icon,
  IconButton,
  ProgressBar,
} from "@nothomealone/design-system";
import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { formatBytesToRead, formatSize } from "../../shell/units.ts";
import type { PickedUpload } from "../../shell/use-picked-uploads.ts";
import { IconTile } from "./document-parts.tsx";
import type { DocumentFileEntry, DocumentFiles } from "./use-document-files.ts";

interface FilesFieldProps {
  readonly label: string;
  readonly files: DocumentFiles;
  /** True once the form was sent, when having no file is an error. */
  readonly checked: boolean;
  /** True while the form saves, or is hidden behind another dialog: a drop is ignored. */
  readonly disabled: boolean;
}

/**
 * The files of a document's form: picked or dropped anywhere on the page, each uploading at once,
 * in a list whose order the member changes. Removing a file the document has now only marks it,
 * with Keep to take that back, as saving deletes it for good.
 */
export function FilesField({ label, files, checked, disabled }: FilesFieldProps) {
  const { t } = useTranslation("documents");
  const labelId = useId();
  const messageId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const missing = checked && files.count === 0;
  const chooser = {
    onClick: () => picker.current?.click(),
    ...(missing ? { "aria-invalid": true, "aria-describedby": messageId } : {}),
  };

  return (
    <div role="group" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="type-label text-foreground">
        {label}
      </span>
      {/* The buttons open it; it is no stop of its own. */}
      <input
        ref={picker}
        type="file"
        multiple
        accept="image/*,application/pdf"
        aria-label={t("files.input")}
        aria-hidden="true"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          files.add(Array.from(event.target.files ?? []));
          // The same file can be picked again, after it was removed.
          event.target.value = "";
        }}
      />
      {/* At the end of the page, so the overlay shows over the form's own dialog. */}
      {createPortal(
        <DropZone
          disabled={disabled}
          onFiles={files.add}
          label={t("files.dropTitle")}
          description={t("files.limits", { max: DOCUMENT_FILES_MAX })}
        />,
        document.body,
      )}
      {files.entries.length === 0 ? (
        <button
          type="button"
          {...chooser}
          className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed border-input bg-transparent p-4 text-center text-foreground hover:bg-accent aria-invalid:border-destructive"
        >
          <Icon name="upload" size={20} className="text-muted-foreground" />
          <span className="type-body">
            <span className="font-semibold">{t("files.choose")}</span> {t("files.drop")}
          </span>
          <span className="type-body-sm text-muted-foreground">
            {t("files.limits", { max: DOCUMENT_FILES_MAX })}
          </span>
        </button>
      ) : (
        <>
          <ul
            aria-labelledby={labelId}
            className="m-0 flex list-none flex-col rounded-md border border-solid border-border p-0"
          >
            {files.entries.map((entry, index) => (
              <li
                key={entry.id}
                className="border-t border-solid border-border first:border-t-0 px-3 py-2"
              >
                <FileRow
                  entry={entry}
                  files={files}
                  isFirst={index === 0}
                  isLast={index === files.entries.length - 1}
                />
              </li>
            ))}
          </ul>
          <Button
            {...chooser}
            variant="secondary"
            iconLeft={<Icon name="plus" size={14} />}
            disabled={files.count >= DOCUMENT_FILES_MAX}
            className="self-start"
          >
            {t("files.addMore")}
          </Button>
        </>
      )}
      {missing ? (
        <p id={messageId} className="m-0 type-body-sm text-destructive-text">
          {t("files.needsFile")}
        </p>
      ) : null}
      {files.tooMany ? (
        <Alert tone="warning">{t("files.tooMany", { max: DOCUMENT_FILES_MAX })}</Alert>
      ) : null}
      <p role="status" className="m-0 type-body-sm text-muted-foreground empty:hidden">
        {files.sending > 0 ? t("files.sending", { count: files.sending }) : null}
      </p>
    </div>
  );
}

function FileRow({
  entry,
  files,
  isFirst,
  isLast,
}: {
  readonly entry: DocumentFileEntry;
  readonly files: DocumentFiles;
  readonly isFirst: boolean;
  readonly isLast: boolean;
}) {
  const { t } = useTranslation("documents");
  const name = nameOf(entry);
  const removed = entry.kind === "stored" && entry.removed;
  const movable = entry.kind !== "refused" && !removed && !(isFirst && isLast);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <FileTile entry={entry} />
      <div className="flex min-w-32 flex-1 flex-col gap-0.5">
        <span
          className={
            removed
              ? "type-body wrap-anywhere text-subtle-foreground line-through"
              : "type-body wrap-anywhere"
          }
        >
          {name}
        </span>
        <FileState entry={entry} />
      </div>
      <div className="flex flex-none items-center">
        {entry.kind === "upload" &&
        entry.upload.state === "failed" &&
        entry.upload.failure?.kind !== "too-large" ? (
          <IconButton
            label={t("files.retryNamed", { name })}
            icon={<Icon name="refresh-cw" size={16} />}
            onClick={() => {
              files.retry(entry.id);
            }}
          />
        ) : null}
        {movable ? (
          <>
            <MoveButton
              label={t("files.moveUp", { name })}
              icon={<Icon name="chevron-up" size={16} />}
              onClick={
                isFirst
                  ? undefined
                  : () => {
                      files.move(entry.id, -1);
                    }
              }
            />
            <MoveButton
              label={t("files.moveDown", { name })}
              icon={<Icon name="chevron-down" size={16} />}
              onClick={
                isLast
                  ? undefined
                  : () => {
                      files.move(entry.id, 1);
                    }
              }
            />
          </>
        ) : null}
        {removed ? (
          <Button
            variant="ghost"
            aria-label={t("files.keepNamed", { name })}
            onClick={() => {
              files.keep(entry.id);
            }}
          >
            {t("files.keep")}
          </Button>
        ) : (
          <IconButton
            label={t("files.remove", { name })}
            icon={<Icon name="x" size={16} />}
            onClick={() => {
              files.remove(entry.id);
            }}
          />
        )}
      </div>
    </div>
  );
}

/** `aria-disabled` rather than `disabled`, so moving a file to an end never drops the focus. */
function MoveButton({
  label,
  icon,
  onClick,
}: {
  readonly label: string;
  readonly icon: ReactNode;
  /** Undefined where there is nowhere to move. */
  readonly onClick: (() => void) | undefined;
}) {
  return (
    <IconButton
      label={label}
      icon={icon}
      aria-disabled={onClick === undefined || undefined}
      onClick={onClick}
      className="aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground aria-disabled:active:bg-transparent"
    />
  );
}

function nameOf(entry: DocumentFileEntry): string {
  if (entry.kind === "stored") return entry.file.name;
  return entry.kind === "upload" ? entry.upload.file.name : entry.name;
}

/** A stored photo's thumbnail; an icon for a PDF, a refused file or one just picked. */
function FileTile({ entry }: { readonly entry: DocumentFileEntry }) {
  if (entry.kind === "refused") return <IconTile icon="file-x" />;
  if (entry.kind === "upload") {
    return (
      <IconTile icon={entry.upload.file.type.startsWith("image/") ? "file-image" : "file-text"} />
    );
  }
  if (entry.file.thumbnailUrl === null) return <IconTile icon="file-text" />;
  return (
    <img
      src={entry.file.thumbnailUrl}
      alt=""
      className="size-10 flex-none rounded-md bg-neutral-subtle object-cover"
    />
  );
}

/** The line under a file's name: its size, how far its upload is, or what is wrong with it. */
function FileState({ entry }: { readonly entry: DocumentFileEntry }) {
  const { t, i18n } = useTranslation("documents");
  if (entry.kind === "refused") return <Wrong>{t("files.notSupported")}</Wrong>;
  if (entry.kind === "stored") {
    return entry.removed ? (
      <Wrong>{t("files.deletedOnSave")}</Wrong>
    ) : (
      <Quiet>{formatBytesToRead(entry.file.size, i18n.language)}</Quiet>
    );
  }
  const { upload } = entry;
  if (upload.state === "queued") return <Quiet>{t("files.waiting")}</Quiet>;
  if (upload.state === "uploading") return <Sending upload={upload} />;
  if (upload.state === "failed") return <UploadFailed upload={upload} />;
  return <Quiet>{formatBytesToRead(upload.file.size, i18n.language)}</Quiet>;
}

function Sending({ upload }: { readonly upload: PickedUpload }) {
  const { t } = useTranslation("documents");
  const { size, name } = upload.file;
  const percent = size === 0 ? 0 : Math.floor((upload.bytesSent / size) * 100);
  const words = t("files.sent", { percent });
  return (
    <>
      <Quiet>{words}</Quiet>
      <ProgressBar value={percent} size="sm" label={name} valueText={words} />
    </>
  );
}

function UploadFailed({ upload }: { readonly upload: PickedUpload }) {
  const { t, i18n } = useTranslation("documents");
  const failure = upload.failure;
  if (failure?.kind === "too-large") {
    return (
      <Wrong>
        {failure.limitBytes === undefined
          ? t("files.tooLargeNoLimit")
          : t("files.tooLarge", { limit: formatSize(failure.limitBytes, i18n.language) })}
      </Wrong>
    );
  }
  return (
    <Wrong>{t(failure?.kind === "storage-full" ? "files.storageFull" : "files.failed")}</Wrong>
  );
}

function Quiet({ children }: { readonly children: ReactNode }) {
  return <span className="type-body-sm text-muted-foreground">{children}</span>;
}

function Wrong({ children }: { readonly children: ReactNode }) {
  return <span className="type-body-sm text-destructive-text">{children}</span>;
}
