import type { MarkdownEditorLabels } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

/** MarkdownEditor's toolbar and link dialog words in the page's language. */
export function useMarkdownEditorLabels(): MarkdownEditorLabels {
  const { t } = useTranslation();
  return {
    toolbar: t("markdownEditor.toolbar"),
    bold: t("markdownEditor.bold"),
    italic: t("markdownEditor.italic"),
    heading: t("markdownEditor.heading"),
    subheading: t("markdownEditor.subheading"),
    bulletedList: t("markdownEditor.bulletedList"),
    numberedList: t("markdownEditor.numberedList"),
    quote: t("markdownEditor.quote"),
    link: t("markdownEditor.link"),
    linkDialogTitle: t("markdownEditor.linkDialogTitle"),
    linkAddress: t("markdownEditor.linkAddress"),
    saveLink: t("markdownEditor.saveLink"),
    removeLink: t("markdownEditor.removeLink"),
    cancel: t("markdownEditor.cancel"),
    close: t("markdownEditor.close"),
    invalidLinkAddress: t("markdownEditor.invalidLinkAddress"),
  };
}
