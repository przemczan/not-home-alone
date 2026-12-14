import { ButtonLink } from "../Button/index.ts";
import { Dialog } from "../Dialog/index.ts";
import { Icon } from "../Icon/index.ts";

/** ImageViewer's words, for the screen's language. */
export interface ImageViewerLabels {
  /** The link that downloads the full-size original. */
  downloadOriginal: string;
  /** The close button's name. */
  close: string;
}

export const englishImageViewerLabels: ImageViewerLabels = {
  downloadOriginal: "Download original",
  close: "Close",
};

export interface ImageViewerProps {
  /** Shown as a modal while true; Escape, the close button and the backdrop call `onClose`. */
  open: boolean;
  /** The file's name: the dialog's title and the picture's alt text. */
  name: string;
  /** The display copy shown, scaled to fit the viewport. */
  src: string;
  /** The full-size original, which the Download link saves by its name. */
  originalUrl: string;
  onClose: () => void;
  /** @defaultValue englishImageViewerLabels */
  labels?: ImageViewerLabels;
}

/**
 * A chat image shown large in a modal Dialog: the display copy scaled to fit the viewport under
 * the file's name, with a "Download original" link and a close button. Focus is trapped and
 * returns to the opener as in Dialog.
 *
 * @example
 * <ImageViewer open={open} name="cat.jpg" src="/files/1/display" originalUrl="/files/1"
 *   onClose={() => setOpen(false)} labels={labels} />
 */
export function ImageViewer({
  open,
  name,
  src,
  originalUrl,
  onClose,
  labels = englishImageViewerLabels,
}: ImageViewerProps) {
  return (
    <Dialog
      open={open}
      title={<span className="break-words">{name}</span>}
      onClose={onClose}
      closeLabel={labels.close}
      width={1000}
      actions={
        <ButtonLink
          href={originalUrl}
          download={name}
          variant="secondary"
          iconLeft={<Icon name="download" size={14} />}
        >
          {labels.downloadOriginal}
        </ButtonLink>
      }
    >
      <img
        src={src}
        alt={name}
        className="mx-auto block h-auto max-h-96 max-w-full object-contain"
      />
    </Dialog>
  );
}
