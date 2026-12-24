import type { DocumentCategory, DocumentSummary } from "@nothomealone/contracts";
import {
  AvatarStack,
  Badge,
  Icon,
  Section,
  useMediaQuery,
  type IconName,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BackLink as ShellBackLink } from "../../shell/back-link.tsx";
import { localDate } from "../../shell/repeat/repeat-summary.ts";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { daysUntil, expiryStateOf } from "./expiry.ts";
import { documentsPath } from "./paths.ts";
import type { People } from "./use-people.ts";

const categoryIcons = {
  warranties: "receipt-text",
  insurance: "umbrella",
  car: "car",
  home: "door-open",
  identity: "id-card",
  health: "heart-pulse",
  money: "wallet",
  contracts: "signature",
  "school-and-work": "graduation-cap",
  other: "file",
} as const satisfies Record<DocumentCategory, IconName>;

/** The square a row starts with: an icon on a quiet tile. */
export function IconTile({ icon }: { readonly icon: IconName }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 flex-none place-items-center rounded-md bg-neutral-subtle text-neutral-foreground"
    >
      <Icon name={icon} size={20} />
    </span>
  );
}

export function CategoryTile({ category }: { readonly category: DocumentCategory }) {
  return <IconTile icon={categoryIcons[category]} />;
}

/** A `YYYY-MM-DD` day in full, as the language writes it: "3 January 2027". */
export function longDay(day: string, language: string): string {
  return formatDay(day, language, "long");
}

function formatDay(day: string, language: string, dateStyle: "long" | "medium"): string {
  return new Intl.DateTimeFormat(language, { dateStyle }).format(localDate(day));
}

/**
 * When a document expires or expired, in words, against the member's `today`; `medium` shortens
 * the month's name.
 */
export function expiryText(
  expiresOn: string | null,
  today: string,
  t: TFunction<"documents">,
  language: string,
  dateStyle: "long" | "medium" = "long",
): string {
  if (expiresOn === null) return t("expiry.none");
  const state = expiryStateOf(expiresOn, today);
  if (state === "later") return t("expiry.on", { date: formatDay(expiresOn, language, dateStyle) });
  if (state !== "soon") {
    return t("expiry.expiredOn", { date: formatDay(expiresOn, language, dateStyle) });
  }
  const count = daysUntil(expiresOn, today);
  if (count === 0) return t("expiry.today");
  return count === 1 ? t("expiry.tomorrow") : t("expiry.inDays", { count });
}

/** The badge of a document that expires soon or has expired; any other state has none. */
export function ExpiryBadge({
  expiresOn,
  today,
}: {
  readonly expiresOn: string;
  readonly today: string;
}) {
  const { t, i18n } = useTranslation("documents");
  // A badge stays on one line, so on a phone a long month's name would run out of its row.
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const soon = expiryStateOf(expiresOn, today) === "soon";
  return (
    <Badge
      tone={soon ? "warning" : "danger"}
      icon={<Icon name={soon ? "clock" : "circle-alert"} size={14} />}
    >
      {expiryText(expiresOn, today, t, i18n.language, wide ? "long" : "medium")}
    </Badge>
  );
}

/** Who sees a document, in a row: the lock, the family, or the chosen members' avatars. */
export function WhoSees({
  document,
  people,
}: {
  readonly document: Pick<DocumentSummary, "ownerId" | "sharing" | "chosenMemberIds">;
  /** Undefined until the members load. */
  readonly people: People | undefined;
}) {
  const { t, i18n } = useTranslation("documents");
  if (document.sharing === "chosen") {
    if (people === undefined) return null;
    const seers = people.seers(document);
    const names = seers.map((person) => (person.isYou ? t("sees.you") : person.name));
    return <AvatarStack members={seers} label={new Intl.ListFormat(i18n.language).format(names)} />;
  }
  const isPrivate = document.sharing === "private";
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon name={isPrivate ? "lock" : "users"} size={16} />
      {t(isPrivate ? "sees.onlyYou" : "sees.family")}
    </span>
  );
}

/** Back to the documents. */
export function BackLink() {
  const { t } = useTranslation("documents");
  return <ShellBackLink to={documentsPath} label={t("document.back")} />;
}

/** A section whose title says how many it holds; the count is for the eye, as its list says it. */
export function CountedSection({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly children: ReactNode;
}) {
  return (
    <Section
      title={
        <span className="flex items-baseline gap-2">
          <span>{title}</span>
          <span aria-hidden="true" className="type-label text-subtle-foreground tabular-nums">
            {count}
          </span>
        </span>
      }
    >
      {children}
    </Section>
  );
}
