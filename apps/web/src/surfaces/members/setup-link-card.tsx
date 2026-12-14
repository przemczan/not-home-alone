import type { IssuedSetupLink } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { LinkCard } from "./link-card.tsx";

interface SetupLinkCardProps {
  readonly displayName: string;
  readonly link: IssuedSetupLink;
}

/** A member's one-time set-up link, to hand over in person. Key it by the link's URL. */
export function SetupLinkCard({ displayName, link }: SetupLinkCardProps) {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  return (
    <LinkCard
      title={t("members.link.title", { displayName })}
      body={t("members.link.body", { displayName, expiresAt: formatMoment(link.expiresAt) })}
      label={t("members.link.label")}
      url={link.url}
    />
  );
}
