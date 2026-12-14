import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { chatPath } from "./paths.ts";

/** Back to all the conversations: a 44px-high link with an arrow. */
export function BackLink() {
  const { t } = useTranslation("chat");
  return (
    <Link
      to={chatPath}
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("conversation.backToChat")}
    </Link>
  );
}
