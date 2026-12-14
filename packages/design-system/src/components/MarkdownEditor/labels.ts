/** MarkdownEditor's words, for the screen's language: the toolbar, its buttons and the link dialog. */
export interface MarkdownEditorLabels {
  /** The toolbar's name. */
  toolbar: string;
  bold: string;
  italic: string;
  /** The level 2 heading button. */
  heading: string;
  /** The level 3 heading button. */
  subheading: string;
  bulletedList: string;
  numberedList: string;
  quote: string;
  /** The toolbar button that opens the link dialog. */
  link: string;
  linkDialogTitle: string;
  /** The link dialog's address field. */
  linkAddress: string;
  saveLink: string;
  removeLink: string;
  cancel: string;
  /** The link dialog's close button. */
  close: string;
  /** The error for an address that isn't http, https, mailto or relative. */
  invalidLinkAddress: string;
}

export const englishMarkdownEditorLabels: MarkdownEditorLabels = {
  toolbar: "Formatting",
  bold: "Bold",
  italic: "Italic",
  heading: "Heading",
  subheading: "Subheading",
  bulletedList: "Bulleted list",
  numberedList: "Numbered list",
  quote: "Quote",
  link: "Link",
  linkDialogTitle: "Link",
  linkAddress: "Link address",
  saveLink: "Save link",
  removeLink: "Remove link",
  cancel: "Cancel",
  close: "Close",
  invalidLinkAddress: "Use an address that starts with https://, http:// or mailto:.",
};
