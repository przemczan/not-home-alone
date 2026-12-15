import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { notesPath } from "./paths.ts";

/**
 * Back a step: to all the notes unless told where, named by where it leads. A 44px-high link with
 * an arrow.
 */
export function BackLink({
  to = notesPath,
  label,
}: {
  readonly to?: string;
  readonly label?: string;
}) {
  const { t } = useTranslation("notes");
  return (
    <Link
      to={to}
      className="inline-flex min-h-control-md max-w-full items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground"
    >
      <Icon name="arrow-left" size={16} className="flex-none" />
      <span className="truncate">{label ?? t("note.backToNotes")}</span>
    </Link>
  );
}
