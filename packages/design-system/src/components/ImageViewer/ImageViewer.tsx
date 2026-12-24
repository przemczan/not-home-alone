import { useEffect } from "react";
import { ButtonLink } from "../Button/index.ts";
import { Dialog } from "../Dialog/index.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";

/** `aria-disabled` rather than `disabled`, so reaching an end never drops the button's focus. */
function NavigationButton({
  icon,
  label,
  onClick,
}: {
  readonly icon: "chevron-left" | "chevron-right";
  readonly label: string;
  readonly onClick: (() => void) | undefined;
}) {
  return (
    <IconButton
      variant="secondary"
      label={label}
      icon={<Icon name={icon} />}
      aria-disabled={onClick === undefined || undefined}
      onClick={onClick}
      className="aria-disabled:hover:bg-card aria-disabled:active:bg-card"
    />
  );
}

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

/** Moving among several pictures: the footer's buttons and the Left and Right arrow keys. */
export interface ImageViewerNavigation {
  /** Shows the previous picture; undefined on the first, whose button is disabled. */
  onPrevious: (() => void) | undefined;
  /** Shows the next picture; undefined on the last, whose button is disabled. */
  onNext: (() => void) | undefined;
  /** The previous button's name, in the screen's language. */
  previousLabel: string;
  /** The next button's name, in the screen's language. */
  nextLabel: string;
  /** Where the picture is among them: "2 of 2". */
  position: string;
}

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
  /** Moves among several pictures; left out for one alone. */
  navigation?: ImageViewerNavigation;
}

/**
 * A picture, such as a chat image or a document's page, shown large in a modal Dialog: the display
 * copy scaled to fit the viewport under the file's name, with a "Download original" link and a
 * close button. With `navigation`, previous and next buttons, the Left and Right arrow keys and the
 * position move among several pictures. Focus is trapped and returns to the opener as in Dialog.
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
  navigation,
}: ImageViewerProps) {
  const onPrevious = navigation?.onPrevious;
  const onNext = navigation?.onNext;

  // On the document: the keys work wherever focus is in the modal.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      // With a modifier the key is the browser's, such as Alt+Left for back.
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "ArrowLeft") onPrevious?.();
      else if (event.key === "ArrowRight") onNext?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onPrevious, onNext]);

  return (
    <Dialog
      open={open}
      title={<span className="break-words">{name}</span>}
      onClose={onClose}
      closeLabel={labels.close}
      width={1000}
      actions={
        <>
          {navigation && (
            <div className="mr-auto flex items-center gap-2">
              <NavigationButton
                icon="chevron-left"
                label={navigation.previousLabel}
                onClick={onPrevious}
              />
              <NavigationButton
                icon="chevron-right"
                label={navigation.nextLabel}
                onClick={onNext}
              />
              <span aria-live="polite" className="type-body text-muted-foreground">
                {navigation.position}
              </span>
            </div>
          )}
          <ButtonLink
            href={originalUrl}
            download={name}
            variant="secondary"
            iconLeft={<Icon name="download" size={14} />}
          >
            {labels.downloadOriginal}
          </ButtonLink>
        </>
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
