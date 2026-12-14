import type { UploadQueueLabels } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

/** The composer's upload queue's words, in the page's language. */
export function useUploadQueueLabels(): UploadQueueLabels {
  const { t } = useTranslation("chat");
  return {
    uploading: (count) => t("uploads.uploading", { count }),
    uploads: t("uploads.uploads"),
    summary: (done, total, failed) =>
      failed > 0
        ? t("uploads.summaryFailed", { done, total, failed })
        : t("uploads.summary", { done, total }),
    progress: (name) => t("uploads.progress", { name }),
    waiting: (size) => t("uploads.waiting", { size }),
    paused: (bytes) => t("uploads.paused", { bytes }),
    uploaded: (size) => t("uploads.uploaded", { size }),
    failed: t("files.failed"),
    pause: (name) => t("uploads.pause", { name }),
    resume: (name) => t("uploads.resume", { name }),
    cancel: (name) => t("uploads.cancel", { name }),
    remove: (name) => t("uploads.remove", { name }),
    retry: (name) => t("uploads.retry", { name }),
    expand: t("uploads.expand"),
    collapse: t("uploads.collapse"),
    close: t("uploads.close"),
  };
}
