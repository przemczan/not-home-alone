import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { listsPath } from "./paths.ts";

/** Back to all the lists: a 44px-high link with an arrow. */
export function BackLink() {
  const { t } = useTranslation("shopping-list");
  return (
    <Link
      to={listsPath}
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("list.backToLists")}
    </Link>
  );
}
