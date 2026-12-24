import {
  problemTypes,
  type DocumentReminderChoice,
  type FamilyDocument,
} from "@nothomealone/contracts";
import {
  AvatarStack,
  Button,
  Card,
  DescriptionList,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Menu,
  PageHeader,
  PageLayout,
  useMediaQuery,
  useToast,
  type IconName,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDocument } from "../../api/documents.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { useOnline } from "../../shell/use-online.ts";
import { DeleteDialog } from "./delete-dialog.tsx";
import { DocumentFiles, downloadAll } from "./document-files.tsx";
import { EditDocumentForm } from "./document-form.tsx";
import { BackLink, CountedSection, ExpiryBadge, longDay } from "./document-parts.tsx";
import { EarlierVersions } from "./earlier-versions.tsx";
import { expiryStateOf } from "./expiry.ts";
import { documentsPath } from "./paths.ts";
import { RemindersDialog } from "./reminders-dialog.tsx";
import { RenewDialog } from "./renew-dialog.tsx";
import { SharingDialog } from "./sharing-dialog.tsx";
import { useMemberToday } from "./use-member-today.ts";
import { usePeople, type People } from "./use-people.ts";

/** The document page's search: `share` opens "Who sees it", as the toast after adding one does. */
export interface DocumentSearch {
  readonly share?: true;
}

export function validateDocumentSearch(search: Record<string, unknown>): DocumentSearch {
  return search["share"] === true ? { share: true } : {};
}

/**
 * One document. Hidden from the member or deleted while they look at it, it answers as not found,
 * and the page says it is no longer shared with them rather than keeping what it showed.
 */
export function DocumentPage({
  documentId,
  search,
}: {
  readonly documentId: string;
  readonly search: DocumentSearch;
}) {
  const { t } = useTranslation("documents");
  const document = useDocument(documentId);
  const online = useOnline();

  if (problemTypeOf(document.error) === problemTypes.notFound) {
    return (
      <WithoutDocument>
        <Card padding="none">
          <EmptyState
            icon="lock"
            title={t("document.goneTitle")}
            description={t("document.gone")}
            action={
              <RouterButtonLink to={documentsPath} variant="secondary">
                {t("document.all")}
              </RouterButtonLink>
            }
          />
        </Card>
      </WithoutDocument>
    );
  }
  if (document.data !== undefined) {
    return <DocumentDetails document={document.data} shareAtOnce={search.share === true} />;
  }
  return (
    <WithoutDocument>
      {document.isError ? (
        <ErrorState
          title={t("document.loadFailedTitle")}
          description={t("list.loadFailed")}
          onRetry={() => void document.refetch()}
          retryLabel={t("list.tryAgain")}
          retrying={document.isFetching}
        />
      ) : (
        <Card padding="none">
          {online ? (
            <LoadingState label={t("document.loading")} slowMessage={t("list.slow")} />
          ) : (
            <EmptyState
              icon="wifi-off"
              title={t("list.offlineTitle")}
              description={t("list.offline")}
            />
          )}
        </Card>
      )}
    </WithoutDocument>
  );
}

/** The page while there is no document to show. */
function WithoutDocument({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("documents");
  return (
    <PageLayout>
      <PageHeader back={<BackLink />} title={t("document.titleUnknown")} />
      {children}
    </PageLayout>
  );
}

type Opened = "edit" | "renew" | "sharing" | "reminders" | "delete";

/**
 * The document's files, note and earlier versions, with its details, who sees it and its reminders
 * in a column beside them from 1024px, and under them below.
 */
function DocumentDetails({
  document,
  shareAtOnce,
}: {
  readonly document: FamilyDocument;
  readonly shareAtOnce: boolean;
}) {
  const { t, i18n } = useTranslation("documents");
  const navigate = useNavigate();
  const toast = useToast();
  const people = usePeople();
  const today = useMemberToday();
  const [opened, setOpened] = useState<Opened | undefined>(undefined);
  const dialog = opened ?? (shareAtOnce && document.actions.share ? "sharing" : undefined);

  function close() {
    setOpened(undefined);
    // Out of the address, so a reload or Back doesn't open it again.
    if (shareAtOnce) void navigate({ to: ".", search: {}, replace: true });
  }

  function done(title: string) {
    close();
    toast.show({ tone: "success", title });
  }

  return (
    <PageLayout>
      <DocumentHeader document={document} today={today} onOpen={setOpened} />
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-with-aside lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6 lg:gap-8">
          <CountedSection title={t("document.files")} count={document.files.length}>
            <DocumentFiles files={document.files} />
          </CountedSection>
          {document.note === "" ? null : (
            <Card title={t("document.note")}>
              <p className="m-0 type-body whitespace-pre-wrap wrap-anywhere">{document.note}</p>
            </Card>
          )}
          <EarlierVersions history={document.history} people={people} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <DetailsCard document={document} today={today} people={people} />
          <SharingCard
            document={document}
            people={people}
            onChange={() => {
              setOpened("sharing");
            }}
          />
          <RemindersCard
            document={document}
            people={people}
            onChange={() => {
              setOpened("reminders");
            }}
          />
        </div>
      </div>
      {dialog === "edit" ? (
        <EditDocumentForm
          document={document}
          onSaved={() => {
            done(t("toast.saved"));
          }}
          onRenew={() => {
            setOpened("renew");
          }}
          onClose={close}
        />
      ) : null}
      {dialog === "renew" ? (
        <RenewDialog
          document={document}
          onRenewed={(renewed) => {
            done(
              t("toast.renewed", {
                title: renewed.title,
                date: longDay(renewed.expiresOn ?? "", i18n.language),
              }),
            );
          }}
          onClose={close}
        />
      ) : null}
      {dialog === "sharing" && people !== undefined ? (
        <SharingDialog
          document={document}
          people={people}
          onSaved={() => {
            done(t("toast.sharingSaved"));
          }}
          onClose={close}
        />
      ) : null}
      {dialog === "reminders" && people !== undefined && document.expiresOn !== null ? (
        <RemindersDialog
          document={document}
          expiresOn={document.expiresOn}
          people={people}
          onSaved={() => {
            done(t("toast.remindersSaved"));
          }}
          onClose={close}
        />
      ) : null}
      {dialog === "delete" ? (
        <DeleteDialog
          document={document}
          onDeleted={() => {
            void navigate({ to: documentsPath, replace: true });
            toast.show({ tone: "success", title: t("toast.deleted", { title: document.title }) });
          }}
          onClose={close}
        />
      ) : null}
    </PageLayout>
  );
}

/**
 * The title and what the member may do. Renew leads once the document expires soon or has expired,
 * and Edit until then; under 768px Edit is an icon, and the state shows under the title.
 */
function DocumentHeader({
  document,
  today,
  onOpen,
}: {
  readonly document: FamilyDocument;
  readonly today: string;
  readonly onOpen: (dialog: Opened) => void;
}) {
  const { t } = useTranslation("documents");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const due = isDue(document.expiresOn, today);
  const edit = () => {
    onOpen("edit");
  };
  const editButton = wide ? (
    <Button
      key="edit"
      variant={due ? "secondary" : "primary"}
      iconLeft={<Icon name="pencil" size={14} />}
      onClick={edit}
    >
      {t("document.edit")}
    </Button>
  ) : (
    <IconButton
      key="edit"
      variant="secondary"
      label={t("document.edit")}
      icon={<Icon name="pencil" size={16} />}
      onClick={edit}
    />
  );
  const renewButton = (
    <Button
      key="renew"
      variant={due ? "primary" : "secondary"}
      iconLeft={<Icon name="refresh-cw" size={14} />}
      onClick={() => {
        onOpen("renew");
      }}
    >
      {t("document.renew")}
    </Button>
  );

  return (
    <PageHeader
      back={<BackLink />}
      title={<span className="wrap-anywhere">{document.title}</span>}
      details={
        !wide && due && document.expiresOn !== null ? (
          <div className="pt-1">
            <ExpiryBadge expiresOn={document.expiresOn} today={today} />
          </div>
        ) : null
      }
      actions={
        <>
          {document.actions.edit
            ? due
              ? [editButton, renewButton]
              : [renewButton, editButton]
            : null}
          <Menu
            align="end"
            width={232}
            items={[
              {
                label: t("document.downloadAll"),
                icon: <Icon name="download" size={14} />,
                onSelect: () => {
                  downloadAll(document.files);
                },
              },
              ...(document.actions.delete
                ? [
                    { divider: true },
                    {
                      label: t("document.delete"),
                      icon: <Icon name="trash-2" size={14} />,
                      danger: true,
                      onSelect: () => {
                        onOpen("delete");
                      },
                    },
                  ]
                : []),
            ]}
            trigger={
              <IconButton
                variant="ghost"
                label={t("document.more")}
                icon={<Icon name="more-horizontal" size={16} />}
              />
            }
          />
        </>
      }
    />
  );
}

/** Whether a document expires soon or has expired, however long ago. */
function isDue(expiresOn: string | null, today: string): boolean {
  const state = expiryStateOf(expiresOn, today);
  return state !== "none" && state !== "later";
}

function DetailsCard({
  document,
  today,
  people,
}: {
  readonly document: FamilyDocument;
  readonly today: string;
  readonly people: People | undefined;
}) {
  const { t, i18n } = useTranslation("documents");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const { expiresOn } = document;
  const owner = people?.person(document.ownerId);
  const expired = expiresOn !== null && expiresOn < today;
  return (
    <Card title={t("document.details")}>
      <div className="flex flex-col items-start gap-4">
        {wide && expiresOn !== null && isDue(expiresOn, today) ? (
          <ExpiryBadge expiresOn={expiresOn} today={today} />
        ) : null}
        <DescriptionList
          className="w-full"
          labelWidth={96}
          items={[
            {
              label: t(expired ? "document.expired" : "document.expires"),
              value: expiresOn === null ? t("expiry.none") : longDay(expiresOn, i18n.language),
            },
            { label: t("document.category"), value: t(`categories.${document.category}`) },
            {
              label: t("document.addedBy"),
              value: owner?.isYou === true ? t("document.you") : owner?.name,
            },
          ]}
        />
      </div>
    </Card>
  );
}

/** A card's Change, its margins centring the 44px button on the card's one-line title. */
function ChangeButton({
  label,
  onClick,
}: {
  readonly label: string;
  readonly onClick: () => void;
}) {
  const { t } = useTranslation("documents");
  return (
    <Button variant="ghost" className="-mt-1.5 -mb-2" aria-label={label} onClick={onClick}>
      {t("document.change")}
    </Button>
  );
}

function SharingCard({
  document,
  people,
  onChange,
}: {
  readonly document: FamilyDocument;
  readonly people: People | undefined;
  readonly onChange: () => void;
}) {
  const { t, i18n } = useTranslation("documents");
  const seers = people?.seers(document) ?? [];
  const names = new Intl.ListFormat(i18n.language).format(
    seers.map((person) => (person.isYou ? t("sees.you") : person.name)),
  );
  return (
    <Card
      title={t("document.whoSees")}
      actions={
        document.actions.share ? (
          <ChangeButton label={t("document.changeWhoSees")} onClick={onChange} />
        ) : null
      }
    >
      {document.sharing === "private" ? (
        <IconLine icon="lock">{t("sees.onlyYou")}</IconLine>
      ) : (
        <div className="flex flex-col gap-3">
          {document.sharing === "family" ? (
            <IconLine icon="users">{t("sees.family")}</IconLine>
          ) : (
            <p className="m-0 type-body wrap-anywhere">{names}</p>
          )}
          {seers.length === 0 ? null : <AvatarStack members={seers} label={names} />}
        </div>
      )}
    </Card>
  );
}

function RemindersCard({
  document,
  people,
  onChange,
}: {
  readonly document: FamilyDocument;
  readonly people: People | undefined;
  readonly onChange: () => void;
}) {
  const { t, i18n } = useTranslation("documents");
  const { expiresOn, reminders } = document;
  const list = new Intl.ListFormat(i18n.language);
  return (
    <Card
      title={t("reminders.title")}
      actions={
        document.actions.remind && expiresOn !== null ? (
          <ChangeButton label={t("reminders.change")} onClick={onChange} />
        ) : null
      }
    >
      {expiresOn === null || reminders.length === 0 ? (
        <p className="m-0 type-body text-muted-foreground">
          {t(expiresOn === null ? "reminders.needsDate" : "reminders.none")}
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <IconLine icon="bell">{remindersText(reminders, list, t)}</IconLine>
          {people === undefined ? null : (
            <p className="m-0 type-body-sm text-muted-foreground">
              {remindedText(document, people, list, t)}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/** When it reminds, the earliest reminder first: "1 month and 1 week before · On the day". */
function remindersText(
  reminders: readonly DocumentReminderChoice[],
  list: Intl.ListFormat,
  t: TFunction<"documents">,
): string {
  const before = reminders
    .filter((choice) => choice !== "on-the-day")
    .toReversed()
    .map((choice) => t(`reminders.choices.${choice}`));
  return [
    ...(before.length > 0 ? [t("reminders.summary", { times: list.format(before) })] : []),
    ...(reminders.includes("on-the-day") ? [t("reminders.choices.on-the-day")] : []),
  ].join(" · ");
}

/** Whom it reminds: its owner and those picked, the member first, leaving out who can't see it now. */
function remindedText(
  { ownerId, remindedMemberIds }: FamilyDocument,
  people: People,
  list: Intl.ListFormat,
  t: TFunction<"documents">,
): string {
  const reminded = [ownerId, ...remindedMemberIds]
    .map(people.person)
    .filter((person) => !person.removed && person.hasAccess);
  if (reminded.length === 0) return t("reminders.remindsNobody");
  const names = [
    ...reminded.filter((person) => person.isYou).map(() => t("reminders.you")),
    ...reminded.filter((person) => !person.isYou).map((person) => person.name),
  ];
  return t("reminders.reminds", { names: list.format(names) });
}

function IconLine({ icon, children }: { readonly icon: IconName; readonly children: ReactNode }) {
  return (
    <p className="m-0 flex items-center gap-2 type-body">
      <Icon name={icon} size={16} className="flex-none text-muted-foreground" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}
