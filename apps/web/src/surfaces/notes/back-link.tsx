import { useTranslation } from "react-i18next";
import { BackLink as ShellBackLink } from "../../shell/back-link.tsx";
import { notesPath } from "./paths.ts";

/**
 * Back a step: to all the notes unless told where, named by where it leads. The shell's 44px back
 * button.
 */
export function BackLink({
  to = notesPath,
  label,
}: {
  readonly to?: string;
  readonly label?: string;
}) {
  const { t } = useTranslation("notes");
  return <ShellBackLink to={to} label={label ?? t("note.backToNotes")} />;
}
