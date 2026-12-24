import type { EarlierDocumentVersion } from "@nothomealone/contracts";
import { Button, Card, Dialog, Icon } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DocumentFiles } from "./document-files.tsx";
import { CountedSection, IconTile, longDay } from "./document-parts.tsx";
import type { People } from "./use-people.ts";

function expiredText(
  { expiresOn }: EarlierDocumentVersion,
  t: TFunction<"documents">,
  language: string,
): string {
  return expiresOn === null
    ? t("history.noDate")
    : t("expiry.expiredOn", { date: longDay(expiresOn, language) });
}

function renewedText(
  { renewedBy, renewedAt }: EarlierDocumentVersion,
  people: People | undefined,
  t: TFunction<"documents">,
  language: string,
): string | undefined {
  if (people === undefined) return undefined;
  const date = new Intl.DateTimeFormat(language, { dateStyle: "long" }).format(new Date(renewedAt));
  const person = people.person(renewedBy);
  return person.isYou
    ? t("history.renewedByYou", { date })
    : t("history.renewedBy", { name: person.name, date });
}

/** What each Renew replaced, the newest first; each opens with its files, to read only. */
export function EarlierVersions({
  history,
  people,
}: {
  readonly history: readonly EarlierDocumentVersion[];
  readonly people: People | undefined;
}) {
  const { t, i18n } = useTranslation("documents");
  const [opened, setOpened] = useState<string | undefined>(undefined);
  const version = history.find((candidate) => candidate.id === opened);
  const close = () => {
    setOpened(undefined);
  };
  if (history.length === 0) return null;

  return (
    <CountedSection title={t("history.title")} count={history.length}>
      <Card padding="none">
        <ul className="m-0 flex list-none flex-col p-0">
          {history.map((earlier) => (
            <li key={earlier.id} className="border-t border-solid border-border first:border-t-0">
              <button
                type="button"
                className="flex min-h-row w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 py-3 text-left text-foreground hover:bg-accent focus-ring-inset"
                onClick={() => {
                  setOpened(earlier.id);
                }}
              >
                <IconTile icon="history" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body font-semibold">
                    {expiredText(earlier, t, i18n.language)}
                  </span>{" "}
                  <span className="type-body-sm text-muted-foreground">
                    {[
                      t("fileCount", { count: earlier.files.length }),
                      renewedText(earlier, people, t, i18n.language),
                    ]
                      .filter((part) => part !== undefined)
                      .join(" · ")}
                  </span>
                </span>
                <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {version === undefined ? null : (
        <Dialog
          open
          width={640}
          title={t("history.versionTitle")}
          description={[
            expiredText(version, t, i18n.language),
            renewedText(version, people, t, i18n.language),
          ]
            .filter((part) => part !== undefined)
            .join(" · ")}
          closeLabel={t("form.close")}
          onClose={close}
          actions={
            <Button variant="secondary" onClick={close}>
              {t("form.close")}
            </Button>
          }
        >
          <DocumentFiles files={version.files} />
        </Dialog>
      )}
    </CountedSection>
  );
}
