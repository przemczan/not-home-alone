import { useId, useState } from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { formatBytes } from "../../lib/formatBytes.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
import { Icon, type IconName } from "../Icon/index.ts";

/** How a file shows: an image with a thumbnail is a button, video and audio play in the page; any other file is a chip. */
export type MessageAttachmentKind = "image" | "video" | "audio" | "file";

/** MessageAttachment's words, for the screen's language. */
export interface MessageAttachmentLabels {
  /** The link under a video or audio player that downloads the file. */
  download: string;
  /** Shown on the chip of a video or audio file the browser can't play. */
  cantPlay: string;
  /** The name of the thumbnail button that opens an image, for its file's name. */
  openImage: (name: string) => string;
}

export const englishMessageAttachmentLabels: MessageAttachmentLabels = {
  download: "Download",
  cantPlay: "This file can't play here. Download it instead.",
  openImage: (name) => `Open ${name}`,
};

export interface MessageAttachmentProps {
  /** The file's name, as its sender gave it; the download keeps it. */
  name: string;
  /** Where it downloads, and plays, from. */
  url: string;
  /** Its size in bytes. */
  size: number;
  /** The media type its sender declared, which picks the chip's icon. */
  mediaType?: string;
  /** `video` and `audio` play in the page; `image` shows its thumbnail, or a chip without one; `file` is a chip that downloads. */
  kind: MessageAttachmentKind;
  /** A small copy of an image to show inline; an image without one is a chip. */
  thumbnailUrl?: string | null;
  /** A video's poster frame, shown until it plays. */
  displayUrl?: string | null;
  /** The image's upright size in px, so its box keeps its shape before it loads. */
  width?: number | null;
  height?: number | null;
  /** Called when the thumbnail is pressed, to open the image larger. */
  onOpen?: () => void;
  /** @defaultValue englishMessageAttachmentLabels */
  labels?: MessageAttachmentLabels;
  className?: string;
}

/** How many characters of the end of a long name stay whole, the extension among them. */
const KEPT_END = 8;

/** The tallest an image shows in a bubble, in px: its box is never wider than this height allows. */
const IMAGE_MAX_HEIGHT = 320;

/**
 * An image's box, by its shape, so it is sized before it loads: no wider than its own width, nor
 * than `IMAGE_MAX_HEIGHT` tall; a narrower bubble (`max-w-full`) shrinks it whole. None for an
 * image of unknown size, whose box is only capped at `max-h-80`.
 */
function imageBox(
  width: number | null | undefined,
  height: number | null | undefined,
): { readonly width: string; readonly ratio: string } | undefined {
  if (width == null || height == null || width <= 0 || height <= 0) return undefined;
  return {
    width: toCssLength(Math.min(width, (IMAGE_MAX_HEIGHT * width) / height)),
    ratio: `${String(width)} / ${String(height)}`,
  };
}

/** The icon of a file's type, by its kind and media type. */
function iconOf(kind: MessageAttachmentKind, mediaType: string | undefined): IconName {
  const type = mediaType?.toLowerCase() ?? "";
  if (kind === "video" || type.startsWith("video/")) return "file-video-camera";
  if (kind === "audio" || type.startsWith("audio/")) return "file-music";
  if (kind === "image" || type.startsWith("image/")) return "file-image";
  if (/zip|compressed|x-tar|gzip|x-7z|x-rar/.test(type)) return "file-archive";
  if (/spreadsheet|excel|csv/.test(type)) return "file-spreadsheet";
  if (/html|javascript|json|xml|x-sh|x-python/.test(type)) return "file-code";
  if (type.startsWith("text/") || /pdf|msword|wordprocessing|opendocument\.text/.test(type)) {
    return "file-text";
  }
  return "file";
}

/**
 * A file's name that truncates in the middle: its start shortens with an ellipsis while its last
 * characters, the extension among them, stay.
 */
function MiddleTruncatedName({ name }: { readonly name: string }) {
  const characters = Array.from(name);
  if (characters.length <= KEPT_END * 2) return <span className="truncate">{name}</span>;
  return (
    <span className="flex min-w-0">
      <span className="truncate">{characters.slice(0, -KEPT_END).join("")}</span>
      <span className="flex-none whitespace-pre">{characters.slice(-KEPT_END).join("")}</span>
    </span>
  );
}

/** The chip: the type's icon, the name, the size and a download mark, all one download link. */
function FileChip({
  name,
  url,
  size,
  mediaType,
  kind,
  note,
  className,
}: {
  readonly name: string;
  readonly url: string;
  readonly size: number;
  readonly mediaType: string | undefined;
  readonly kind: MessageAttachmentKind;
  readonly note: string | undefined;
  readonly className: string | undefined;
}) {
  const sizeId = useId();
  const noteId = useId();
  return (
    <a
      href={url}
      download={name}
      title={name}
      aria-label={name}
      aria-describedby={note === undefined ? sizeId : `${sizeId} ${noteId}`}
      className={cn(
        "flex min-h-control-md max-w-full min-w-0 items-center gap-2.5 rounded-lg border border-solid border-border bg-card px-3 py-2 text-foreground no-underline",
        "whitespace-normal transition-colors duration-fast ease-out hover:border-border-strong hover:bg-accent",
        interactive,
        className,
      )}
    >
      <span className="grid size-8 flex-none place-items-center rounded-sm bg-muted text-muted-foreground">
        <Icon name={iconOf(kind, mediaType)} size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="min-w-0 type-body-sm font-medium">
          <MiddleTruncatedName name={name} />
        </span>
        <span id={sizeId} className="type-caption text-subtle-foreground">
          {formatBytes(size)}
        </span>
        {note === undefined ? null : (
          <span id={noteId} className="type-caption text-muted-foreground">
            {note}
          </span>
        )}
      </span>
      <span className="flex-none text-subtle-foreground">
        <Icon name="download" size={16} />
      </span>
    </a>
  );
}

/**
 * A file in a chat message, for a MessageBubble's `attachments`. A video plays in the page, no
 * wider than the bubble, and an audio file in a player, each with a Download link under it; one
 * the browser can't play falls back to the chip, saying so. An image with a `thumbnailUrl` shows
 * it inline as a button that calls `onOpen`, its box sized by its `width` and `height` to its shape,
 * at most 320px tall and no wider than the bubble; a video's `displayUrl` is its poster. Any other file,
 * an image without a thumbnail too, is a chip: its type's icon, its name truncated in the middle, its size, and a link that downloads it by
 * its name.
 *
 * @example
 * <MessageAttachment name="report.pdf" url="/api/v1/chat/files/…" size={84_000}
 *   mediaType="application/pdf" kind="file" labels={labels} />
 */
export function MessageAttachment({
  name,
  url,
  size,
  mediaType,
  kind,
  thumbnailUrl,
  displayUrl,
  width,
  height,
  onOpen,
  labels = englishMessageAttachmentLabels,
  className,
}: MessageAttachmentProps) {
  const [unplayable, setUnplayable] = useState(false);
  const playable = kind === "video" || kind === "audio";
  if (kind === "image" && thumbnailUrl != null && onOpen !== undefined) {
    const box = imageBox(width, height);
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={labels.openImage(name)}
        className={cn(
          "m-0 block min-h-control-md min-w-control-md max-w-full rounded-lg border-0 bg-muted p-0 whitespace-normal",
          "transition-opacity duration-fast ease-out hover:opacity-90",
          interactive,
          className,
        )}
      >
        <img
          src={thumbnailUrl}
          alt={name}
          width={width ?? undefined}
          height={height ?? undefined}
          loading="lazy"
          decoding="async"
          style={{ "--nha-image-w": box?.width, "--nha-image-ratio": box?.ratio }}
          className={cn(
            "block h-auto max-w-full rounded-lg",
            box === undefined
              ? "max-h-80 object-contain"
              : "aspect-(--nha-image-ratio) w-(--nha-image-w)",
          )}
        />
      </button>
    );
  }
  if (!playable || unplayable) {
    return (
      <FileChip
        name={name}
        url={url}
        size={size}
        mediaType={mediaType}
        kind={kind}
        note={playable ? labels.cantPlay : undefined}
        className={className}
      />
    );
  }
  const onError = () => {
    setUnplayable(true);
  };
  return (
    <figure
      className={cn("m-0 flex max-w-full min-w-0 flex-col gap-1 whitespace-normal", className)}
    >
      {kind === "video" ? (
        <video
          controls
          preload="metadata"
          playsInline
          src={url}
          poster={displayUrl ?? thumbnailUrl ?? undefined}
          title={name}
          aria-label={name}
          onError={onError}
          className="block h-auto max-w-full rounded-lg bg-muted"
        />
      ) : (
        <audio
          controls
          preload="metadata"
          src={url}
          title={name}
          aria-label={name}
          onError={onError}
          className="block max-w-full"
        />
      )}
      <figcaption className="flex min-w-0 items-center gap-2 type-caption">
        <span className="min-w-0 flex-1 truncate" title={name}>
          {name}
        </span>
        <a
          href={url}
          download={name}
          className={cn(
            "relative hit-area inline-flex flex-none items-center gap-1 font-medium text-current underline underline-offset-2 hover:decoration-2",
            interactive,
          )}
        >
          <Icon name="download" size={14} />
          {labels.download}
        </a>
      </figcaption>
    </figure>
  );
}
