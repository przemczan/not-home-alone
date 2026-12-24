import { Icon } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useDocumentsExpiringSoon } from "../../api/documents.ts";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import {
  TodayCardFrame,
  TodayCardList,
  TodayCardRow,
  todayCardState,
} from "../../shell/today-card.tsx";
import { expiryText } from "./document-parts.tsx";
import { expiryStateOf } from "./expiry.ts";
import { documentPath, documentsPath } from "./paths.ts";
import { useMemberToday } from "./use-member-today.ts";

/**
 * Documents' card on Today (docs/documents/spec.md, Today card): the documents the member sees
 * that expire within a month or expired in the last one, the earliest date first; the server picks
 * the first five, and a link to the documents counts the rest.
 */
export function DocumentsTodayCard({ module }: TodayCardProps) {
  const { t, i18n } = useTranslation("documents");
  const today = useMemberToday();
  const expiring = useDocumentsExpiringSoon(today);
  const documents = expiring.data?.documents ?? [];
  const more = (expiring.data?.total ?? 0) - documents.length;

  return (
    <TodayCardFrame
      module={module}
      title={t("today.title")}
      state={todayCardState(expiring, expiring.data !== undefined, documents.length === 0)}
      error={expiring.error}
      onRetry={() => void expiring.refetch()}
      retrying={expiring.isFetching}
      emptyTitle={t("today.none")}
      footer={
        more > 0 ? { label: t("today.more", { count: more }), href: documentsPath } : undefined
      }
    >
      <TodayCardList label={t("today.listLabel")}>
        {documents.map((document) => (
          <TodayCardRow
            key={document.id}
            href={documentPath(document.id)}
            title={document.title}
            subLine={
              <span
                className={
                  expiryStateOf(document.expiresOn, today) === "soon" ? "" : "text-destructive-text"
                }
              >
                {expiryText(document.expiresOn, today, t, i18n.language)}
              </span>
            }
            trailing={
              document.sharing === "private" ? (
                <span
                  role="img"
                  aria-label={t("today.private")}
                  title={t("today.private")}
                  className="flex-none text-subtle-foreground"
                >
                  <Icon name="lock" size={16} />
                </span>
              ) : undefined
            }
          />
        ))}
      </TodayCardList>
    </TodayCardFrame>
  );
}
