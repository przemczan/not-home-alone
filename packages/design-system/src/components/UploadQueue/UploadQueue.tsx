import { useId, useState } from "react";
import { cn } from "../../lib/cn.ts";
import { formatBytes, formatBytesOf } from "../../lib/formatBytes.ts";
import { Card } from "../Card/index.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";
import { ProgressBar, type ProgressBarTone } from "../ProgressBar/index.ts";

export type UploadQueueState = "queued" | "uploading" | "paused" | "done" | "failed";

/** One upload, as the queue shows it. */
export interface UploadQueueItem {
  id: string;
  /** The file's name. */
  name: string;
  bytesSent: number;
  bytesTotal: number;
  state: UploadQueueState;
  /** Why it failed, in words; shown instead of "Upload failed". */
  error?: string | undefined;
  /** A line shown instead of the status, such as what to do to resume. */
  note?: string | undefined;
}

/** UploadQueue's words, for the screen's language; sizes come already written, such as "3 MB". */
export interface UploadQueueLabels {
  /** The card's title while files upload: "Uploading 3 files". */
  uploading: (count: number) => string;
  /** The card's title once nothing uploads. */
  uploads: string;
  /** "1 of 5 uploaded · 1 failed". */
  summary: (done: number, total: number, failed: number) => string;
  /** A row's progress bar: "Upload of report.pdf". */
  progress: (name: string) => string;
  /** "Waiting · 3 MB". */
  waiting: (size: string) => string;
  /** "Paused · 1 / 4 MB". */
  paused: (bytes: string) => string;
  /** "Uploaded · 1 KB". */
  uploaded: (size: string) => string;
  /** A failure the item gives no words for. */
  failed: string;
  pause: (name: string) => string;
  resume: (name: string) => string;
  cancel: (name: string) => string;
  remove: (name: string) => string;
  retry: (name: string) => string;
  expand: string;
  collapse: string;
  close: string;
}

export const englishUploadQueueLabels: UploadQueueLabels = {
  uploading: (count) => `Uploading ${count} ${count === 1 ? "file" : "files"}`,
  uploads: "Uploads",
  summary: (done, total, failed) =>
    failed > 0 ? `${done} of ${total} uploaded · ${failed} failed` : `${done} of ${total} uploaded`,
  progress: (name) => `Upload of ${name}`,
  waiting: (size) => `Waiting · ${size}`,
  paused: (bytes) => `Paused · ${bytes}`,
  uploaded: (size) => `Uploaded · ${size}`,
  failed: "Upload failed",
  pause: (name) => `Pause upload of ${name}`,
  resume: (name) => `Resume upload of ${name}`,
  cancel: (name) => `Cancel upload of ${name}`,
  remove: (name) => `Remove upload of ${name}`,
  retry: (name) => `Retry upload of ${name}`,
  expand: "Expand uploads",
  collapse: "Collapse uploads",
  close: "Close uploads",
};

export interface UploadQueueProps {
  /** The uploads, in the order they were added. */
  items: UploadQueueItem[];
  /** Shows a Pause button on each upload in progress. */
  onPause?: (id: string) => void;
  /** Shows a Resume button on each paused upload. */
  onResume?: (id: string) => void;
  /** Shows a Cancel button on each unfinished upload (and Remove on a failed one). */
  onCancel?: (id: string) => void;
  /** Shows a Retry button on each failed upload. */
  onRetry?: (id: string) => void;
  /** Shows a Remove button on each finished upload, such as a file attached to a message. */
  onRemove?: (id: string) => void;
  /** Shows a close button in the header; leave it out while it shouldn't be closed. */
  onClose?: () => void;
  /**
   * `docked` floats bottom-right over the page; `inline` sits in the flow, as in a chat composer.
   * @defaultValue "docked"
   */
  placement?: "docked" | "inline";
  /**
   * Opens with only the header showing.
   * @defaultValue false
   */
  defaultCollapsed?: boolean;
  /** @defaultValue englishUploadQueueLabels */
  labels?: UploadQueueLabels;
  className?: string;
}

const statusTone: Record<UploadQueueState, ProgressBarTone> = {
  queued: "neutral",
  uploading: "accent",
  paused: "neutral",
  done: "success",
  failed: "danger",
};

function statusOf(item: UploadQueueItem, labels: UploadQueueLabels): string {
  if (item.note !== undefined) return item.note;
  const bytes = formatBytesOf(item.bytesSent, item.bytesTotal);
  const statuses: Record<UploadQueueState, string> = {
    queued: labels.waiting(formatBytes(item.bytesTotal)),
    uploading: bytes,
    paused: labels.paused(bytes),
    done: labels.uploaded(formatBytes(item.bytesTotal)),
    failed: item.error ?? labels.failed,
  };
  return statuses[item.state];
}

function summaryOf(items: readonly UploadQueueItem[], labels: UploadQueueLabels): string {
  const done = items.filter((item) => item.state === "done").length;
  const failed = items.filter((item) => item.state === "failed").length;
  return labels.summary(done, items.length, failed);
}

interface UploadRowProps {
  readonly item: UploadQueueItem;
  readonly onPause: ((id: string) => void) | undefined;
  readonly onResume: ((id: string) => void) | undefined;
  readonly onCancel: ((id: string) => void) | undefined;
  readonly onRetry: ((id: string) => void) | undefined;
  readonly onRemove: ((id: string) => void) | undefined;
  readonly labels: UploadQueueLabels;
}

function UploadRow({
  item,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  labels,
}: UploadRowProps) {
  const unfinished = item.state !== "done";
  return (
    <li className="flex items-center gap-3 border-b border-solid border-border-subtle px-4 py-2.5 last:border-b-0">
      <span
        className={cn(
          "grid flex-none",
          item.state === "failed" ? "text-destructive-text" : "text-subtle-foreground",
        )}
      >
        <Icon
          name={
            item.state === "done"
              ? "circle-check"
              : item.state === "failed"
                ? "circle-alert"
                : "file"
          }
          size={16}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="truncate type-body-sm font-medium text-foreground" title={item.name}>
          {item.name}
        </span>
        <ProgressBar
          label={labels.progress(item.name)}
          value={item.bytesSent}
          max={Math.max(item.bytesTotal, 1)}
          tone={statusTone[item.state]}
        />
        <span
          className={cn(
            "truncate type-caption",
            item.state === "failed" ? "text-destructive-text" : "text-subtle-foreground",
          )}
        >
          {statusOf(item, labels)}
        </span>
      </div>
      <div className="flex flex-none items-center gap-0.5">
        {item.state === "uploading" && onPause && (
          <IconButton
            label={labels.pause(item.name)}
            icon={<Icon name="pause" size={14} />}
            onClick={() => onPause(item.id)}
          />
        )}
        {item.state === "paused" && onResume && (
          <IconButton
            label={labels.resume(item.name)}
            icon={<Icon name="play" size={14} />}
            onClick={() => onResume(item.id)}
          />
        )}
        {item.state === "failed" && onRetry && (
          <IconButton
            label={labels.retry(item.name)}
            icon={<Icon name="refresh-cw" size={14} />}
            onClick={() => onRetry(item.id)}
          />
        )}
        {unfinished && onCancel && (
          <IconButton
            label={item.state === "failed" ? labels.remove(item.name) : labels.cancel(item.name)}
            icon={<Icon name="x" size={14} />}
            onClick={() => onCancel(item.id)}
          />
        )}
        {!unfinished && onRemove && (
          <IconButton
            label={labels.remove(item.name)}
            icon={<Icon name="x" size={14} />}
            onClick={() => onRemove(item.id)}
          />
        )}
      </div>
    </li>
  );
}

/**
 * The uploads of the page, docked bottom-right: a raised Card with a row per file (name,
 * ProgressBar, status, and Pause / Resume / Cancel / Retry / Remove), and a header with how many
 * are done and collapse and close controls. `placement="inline"` puts it in the page's flow
 * instead, as a chat composer does. Purely presentational: the caller keeps the uploads and their
 * state, and gives its words through `labels`.
 *
 * @example
 * <UploadQueue items={uploads} onPause={pause} onResume={resume} onCancel={cancel} onClose={clear} />
 */
export function UploadQueue({
  items,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  onClose,
  placement = "docked",
  defaultCollapsed = false,
  labels = englishUploadQueueLabels,
  className,
}: UploadQueueProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const listId = useId();
  if (items.length === 0) return null;
  const active = items.filter((item) => item.state !== "done" && item.state !== "failed").length;
  return (
    <Card
      variant={placement === "docked" ? "raised" : "outline"}
      padding="none"
      title={active > 0 ? labels.uploading(active) : labels.uploads}
      subtitle={summaryOf(items, labels)}
      className={cn(
        placement === "docked"
          ? "fixed right-6 bottom-6 z-drawer w-96 max-w-full shadow-lg"
          : "w-full min-w-0",
        className,
      )}
      actions={
        <>
          <IconButton
            label={collapsed ? labels.expand : labels.collapse}
            aria-expanded={!collapsed}
            aria-controls={listId}
            icon={<Icon name={collapsed ? "chevron-up" : "chevron-down"} size={16} />}
            onClick={() => setCollapsed(!collapsed)}
          />
          {onClose && (
            <IconButton label={labels.close} icon={<Icon name="x" size={16} />} onClick={onClose} />
          )}
        </>
      }
    >
      <ul id={listId} hidden={collapsed} className="m-0 max-h-80 list-none overflow-y-auto p-0">
        {items.map((item) => (
          <UploadRow
            key={item.id}
            item={item}
            onPause={onPause}
            onResume={onResume}
            onCancel={onCancel}
            onRetry={onRetry}
            onRemove={onRemove}
            labels={labels}
          />
        ))}
      </ul>
    </Card>
  );
}
