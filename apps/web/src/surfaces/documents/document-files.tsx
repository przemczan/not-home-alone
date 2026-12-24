import type { DocumentFile } from "@nothomealone/contracts";
import { ButtonLink, Card, Icon, IconButtonLink, ImageViewer } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatBytesToRead } from "../../shell/units.ts";
import { IconTile } from "./document-parts.tsx";

type Photo = DocumentFile & { readonly displayUrl: string };

function isPhoto(file: DocumentFile): file is Photo {
  return file.displayUrl !== null;
}

/**
 * A document's files, or an earlier version's: its photos as a grid, each opening large with the
 * others a press away, then its PDFs, which the browser's own viewer opens in a new tab.
 */
export function DocumentFiles({ files }: { readonly files: readonly DocumentFile[] }) {
  const { t, i18n } = useTranslation("documents");
  const photos = files.filter(isPhoto);
  const papers = files.filter((file) => !isPhoto(file));
  const [viewing, setViewing] = useState<string | undefined>(undefined);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {photos.length === 0 ? null : (
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-3">
          {photos.map((photo) => (
            <li key={photo.id} className="min-w-0">
              <button
                type="button"
                aria-label={t("document.openFile", { name: photo.name })}
                className="flex w-full cursor-pointer flex-col overflow-hidden rounded-lg border border-solid border-border bg-card p-0 text-left text-foreground hover:border-input"
                onClick={() => {
                  setViewing(photo.id);
                }}
              >
                <img
                  src={photo.thumbnailUrl ?? photo.displayUrl}
                  alt=""
                  loading="lazy"
                  className="aspect-4/3 w-full bg-neutral-subtle object-cover"
                />
                <span className="w-full truncate px-3 py-2 type-body-sm">{photo.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {papers.length === 0 ? null : (
        <Card padding="none">
          <ul className="m-0 flex list-none flex-col p-0">
            {papers.map((paper) => (
              <li
                key={paper.id}
                className="flex flex-wrap items-center gap-3 border-t border-solid border-border px-4 py-3 first:border-t-0"
              >
                <IconTile icon="file-text" />
                <span className="flex min-w-32 flex-1 flex-col">
                  <span className="type-body font-semibold wrap-anywhere">{paper.name}</span>
                  <span className="type-body-sm text-muted-foreground">
                    {t("document.pdf", { size: formatBytesToRead(paper.size, i18n.language) })}
                  </span>
                </span>
                <span className="flex flex-none items-center gap-1">
                  <ButtonLink
                    variant="secondary"
                    href={paper.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t("document.openFile", { name: paper.name })}
                    iconLeft={<Icon name="external-link" size={14} />}
                  >
                    {t("document.open")}
                  </ButtonLink>
                  <IconButtonLink
                    href={paper.downloadUrl}
                    download={paper.name}
                    label={t("document.downloadFile", { name: paper.name })}
                    icon={<Icon name="download" size={16} />}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <PhotoViewer photos={photos} viewing={viewing} onView={setViewing} />
    </div>
  );
}

/** The photo open large, with the ones before and after it. */
function PhotoViewer({
  photos,
  viewing,
  onView,
}: {
  readonly photos: readonly Photo[];
  readonly viewing: string | undefined;
  readonly onView: (photoId: string | undefined) => void;
}) {
  const { t } = useTranslation("documents");
  const index = photos.findIndex((photo) => photo.id === viewing);
  const photo = photos[index];
  if (photo === undefined) return null;
  const goTo = (other: Photo | undefined) =>
    other === undefined
      ? undefined
      : () => {
          onView(other.id);
        };

  return (
    <ImageViewer
      open
      name={photo.name}
      src={photo.displayUrl}
      originalUrl={photo.downloadUrl}
      labels={{ downloadOriginal: t("viewer.downloadOriginal"), close: t("viewer.close") }}
      {...(photos.length > 1
        ? {
            navigation: {
              onPrevious: goTo(photos[index - 1]),
              onNext: goTo(photos[index + 1]),
              previousLabel: t("viewer.previous"),
              nextLabel: t("viewer.next"),
              position: t("viewer.position", { number: index + 1, total: photos.length }),
            },
          }
        : {})}
      onClose={() => {
        onView(undefined);
      }}
    />
  );
}

/** Long enough apart that a browser takes each click as a download of its own. */
const BETWEEN_DOWNLOADS_MS = 300;

/** Downloads every file under its own name; the browser may ask once whether to allow several. */
export function downloadAll(files: readonly DocumentFile[]): void {
  files.forEach((file, index) => {
    window.setTimeout(() => {
      const link = window.document.createElement("a");
      link.href = file.downloadUrl;
      link.download = file.name;
      link.click();
    }, index * BETWEEN_DOWNLOADS_MS);
  });
}
