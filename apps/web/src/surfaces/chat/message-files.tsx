import type { ChatMessageFile } from "@nothomealone/contracts";
import { ImageViewer, MessageAttachment } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * A message's files, for its bubble's `attachments`: an image shows its thumbnail, and a tap opens
 * it large with a link to the original; video and audio play in the page with a Download link, and
 * any other file is a chip that downloads it by its name.
 */
export function MessageFiles({ files }: { readonly files: readonly ChatMessageFile[] }) {
  const { t } = useTranslation("chat");
  const [viewing, setViewing] = useState<ChatMessageFile | null>(null);
  const labels = {
    download: t("files.download"),
    cantPlay: t("files.cantPlay"),
    openImage: (name: string) => t("files.openImage", { name }),
  };
  return (
    <>
      {files.map((file) => (
        <MessageAttachment
          key={file.id}
          name={file.name}
          url={file.url}
          size={file.size}
          mediaType={file.mediaType}
          kind={file.kind}
          thumbnailUrl={file.thumbnailUrl}
          displayUrl={file.displayUrl}
          width={file.width}
          height={file.height}
          onOpen={() => {
            setViewing(file);
          }}
          labels={labels}
        />
      ))}
      {viewing?.displayUrl != null && (
        <ImageViewer
          open
          name={viewing.name}
          src={viewing.displayUrl}
          originalUrl={viewing.url}
          onClose={() => {
            setViewing(null);
          }}
          labels={{ downloadOriginal: t("files.downloadOriginal"), close: t("files.closeViewer") }}
        />
      )}
    </>
  );
}

/** What a quote of a message of files alone shows: its one file's name, or how many it has. */
export function MessageFilesSummary({
  fileCount,
  firstFileName,
}: {
  readonly fileCount: number;
  readonly firstFileName: string | null;
}) {
  const { t } = useTranslation("chat");
  if (fileCount === 0) return null;
  return (
    <span className="truncate">
      {fileCount === 1 && firstFileName !== null
        ? firstFileName
        : t("files.count", { count: fileCount })}
    </span>
  );
}
