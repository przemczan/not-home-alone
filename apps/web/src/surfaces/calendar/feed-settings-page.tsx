import type {
  CalendarFeedLink,
  MadeCalendarFeedLink,
  MemberCalendarFeedLink,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CopyField,
  DataTable,
  Dialog,
  PageHeader,
  PageLayout,
  Switch,
  useToast,
  type CopyOutcome,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useCalendarFeedLinks,
  useEndMemberCalendarFeedLink,
  useMakeCalendarFeedLink,
  useMyCalendarFeedLink,
  useSetMyCalendarFeedLink,
  useTurnOffCalendarFeed,
} from "../../api/calendar.ts";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { ConfirmedAction } from "../../shell/action-section.tsx";
import { commonErrorKey } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { BackLink } from "./event-parts.tsx";

/**
 * The calendar's settings at `/calendar/settings`: the member's phone calendar feed, and for an
 * admin every member's feed link.
 */
export function CalendarSettingsPage() {
  const { t } = useTranslation("calendar");
  const session = useSession();
  const admin = session.data?.signedIn === true && actsAsAdmin(session.data.member);
  return (
    <PageLayout width="narrow">
      <PageHeader eyebrow={<BackLink />} title={t("feed.pageTitle")} />
      <PhoneCalendarSection />
      {admin ? <MemberFeedLinksSection /> : null}
    </PageLayout>
  );
}

/** Subscribing a phone's calendar app: no link yet, one just made, or one made earlier. */
export function PhoneCalendarSection() {
  const { t } = useTranslation("calendar");
  const link = useMyCalendarFeedLink();
  const [made, setMade] = useState<MadeCalendarFeedLink | undefined>(undefined);
  const mine = link.data?.link ?? null;
  return (
    <FeedGroup title={t("feed.title")} description={t("feed.intro")}>
      <div className="flex min-w-0 flex-col gap-4">
        {link.isError ? <Alert tone="danger">{t("feed.loadFailed")}</Alert> : null}
        {made !== undefined ? (
          <MadeLink
            key={made.url}
            made={made}
            onDismiss={() => {
              setMade(undefined);
            }}
          />
        ) : null}
        {made === undefined && link.isSuccess ? (
          mine === null ? (
            <NoLink onMade={setMade} />
          ) : (
            <ExistingLink link={mine} onMade={setMade} />
          )
        ) : null}
      </div>
    </FeedGroup>
  );
}

/** One group of the page: a heading that names the region, a line on what it does, and a Card. */
function FeedGroup({
  title,
  description,
  flush = false,
  children,
}: {
  readonly title: string;
  readonly description: string;
  readonly flush?: boolean;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {title}
        </h2>
        <p className="m-0 type-body-sm text-muted-foreground">{description}</p>
      </div>
      {/* min-w-0, so a wide table scrolls inside the card rather than widening the page. */}
      <Card padding={flush ? "none" : "md"} className="min-w-0">
        {children}
      </Card>
    </section>
  );
}

function errorText(error: unknown, t: TFunction<"calendar">): string {
  return t(commonErrorKey(error), { ns: "common" });
}

function NoLink({ onMade }: { readonly onMade: (made: MadeCalendarFeedLink) => void }) {
  const { t } = useTranslation("calendar");
  const make = useMakeCalendarFeedLink();
  const [onlyTakingPart, setOnlyTakingPart] = useState(false);
  return (
    <>
      <Switch
        label={t("feed.onlyTakingPart")}
        description={t("feed.onlyTakingPartHint")}
        checked={onlyTakingPart}
        onChange={setOnlyTakingPart}
      />
      {make.isError ? <Alert tone="danger">{errorText(make.error, t)}</Alert> : null}
      <div>
        <Button
          loading={make.isPending}
          onClick={() => {
            make.mutate(onlyTakingPart, { onSuccess: onMade });
          }}
        >
          {t("feed.make")}
        </Button>
      </div>
    </>
  );
}

/** The link just made, with its address: shown this once. */
function MadeLink({
  made,
  onDismiss,
}: {
  readonly made: MadeCalendarFeedLink;
  readonly onDismiss: () => void;
}) {
  const { t } = useTranslation("calendar");
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);

  function onCopy(outcome: CopyOutcome) {
    setCopyFailed(outcome === "failed");
    if (outcome === "copied") toast.show({ tone: "success", title: t("feed.copied") });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Alert tone="warning">{t("feed.shownOnce")}</Alert>
      <CopyField
        label={t("feed.address")}
        value={made.url}
        onCopy={onCopy}
        messages={{ copy: () => t("feed.copy"), copied: t("feed.copied"), failed: null }}
      />
      {copyFailed ? <Alert tone="danger">{t("feed.copyFailed")}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={made.webcalUrl}>{t("feed.addToCalendar")}</ButtonLink>
        <Button variant="secondary" onClick={onDismiss}>
          {t("feed.done")}
        </Button>
      </div>
    </div>
  );
}

function ExistingLink({
  link,
  onMade,
}: {
  readonly link: CalendarFeedLink;
  readonly onMade: (made: MadeCalendarFeedLink) => void;
}) {
  const { t } = useTranslation("calendar");
  const formatMoment = useFormatMoment();
  const toast = useToast();
  const set = useSetMyCalendarFeedLink();
  const make = useMakeCalendarFeedLink();
  const turnOff = useTurnOffCalendarFeed();
  return (
    <>
      <p className="m-0 type-body text-foreground">
        {link.lastFetchedAt === null
          ? t("feed.madeNever", { createdAt: formatMoment(link.createdAt) })
          : t("feed.madeFetched", {
              createdAt: formatMoment(link.createdAt),
              lastFetchedAt: formatMoment(link.lastFetchedAt),
            })}
      </p>
      <Switch
        label={t("feed.onlyTakingPart")}
        description={t("feed.onlyTakingPartHint")}
        checked={link.onlyTakingPart}
        disabled={set.isPending}
        onChange={(checked) => {
          set.mutate(checked);
        }}
      />
      {set.isError ? <Alert tone="danger">{errorText(set.error, t)}</Alert> : null}
      <div className="-mx-4 -mb-4 flex min-w-0 flex-col border-t border-solid border-border">
        <ConfirmedAction
          title={t("feed.renew.title")}
          description={t("feed.renew.description")}
          action={t("feed.renew.action")}
          confirmTitle={t("feed.renew.confirmTitle")}
          confirmBody={t("feed.renew.confirmBody")}
          confirmAction={t("feed.renew.confirm")}
          pending={make.isPending}
          error={make.isError ? errorText(make.error, t) : undefined}
          onOpen={() => {
            make.reset();
          }}
          confirm={{
            run: (close) => {
              make.mutate(link.onlyTakingPart, { onSuccess: onMade, onSettled: close });
            },
          }}
        />
        <ConfirmedAction
          title={t("feed.turnOff.title")}
          description={t("feed.turnOff.description")}
          action={t("feed.turnOff.action")}
          variant="danger-ghost"
          confirmTitle={t("feed.turnOff.confirmTitle")}
          confirmBody={t("feed.turnOff.confirmBody")}
          confirmAction={t("feed.turnOff.confirm")}
          danger
          pending={turnOff.isPending}
          error={turnOff.isError ? errorText(turnOff.error, t) : undefined}
          onOpen={() => {
            turnOff.reset();
          }}
          confirm={{
            run: (close) => {
              turnOff.mutate(undefined, {
                onSuccess: () => {
                  toast.show({ tone: "success", title: t("feed.turnOff.done") });
                },
                onSettled: close,
              });
            },
          }}
        />
      </div>
    </>
  );
}

/** For an admin: every member's feed link, each to end. */
function MemberFeedLinksSection() {
  const { t } = useTranslation("calendar");
  const formatMoment = useFormatMoment();
  const toast = useToast();
  const links = useCalendarFeedLinks(true);
  const end = useEndMemberCalendarFeedLink();
  const [ending, setEnding] = useState<MemberCalendarFeedLink | undefined>(undefined);

  function close() {
    setEnding(undefined);
  }

  return (
    <FeedGroup title={t("feed.members.title")} description={t("feed.members.intro")} flush>
      {links.isError ? (
        <div className="p-4">
          <Alert tone="danger">{t("feed.members.loadFailed")}</Alert>
        </div>
      ) : null}
      {end.isError ? (
        <div className="p-4">
          <Alert tone="danger">{errorText(end.error, t)}</Alert>
        </div>
      ) : null}
      {links.isSuccess ? (
        <DataTable<MemberCalendarFeedLink>
          caption={t("feed.members.title")}
          rowKey="memberId"
          empty={
            <p className="m-0 py-4 type-body-sm text-muted-foreground">{t("feed.members.empty")}</p>
          }
          columns={[
            { key: "displayName", header: t("feed.members.member"), wrap: true },
            {
              key: "createdAt",
              header: t("feed.members.madeOn"),
              render: (row) => formatMoment(row.createdAt),
              muted: true,
            },
            {
              key: "lastFetchedAt",
              header: t("feed.members.lastFetched"),
              render: (row) =>
                row.lastFetchedAt === null
                  ? t("feed.members.neverFetched")
                  : formatMoment(row.lastFetchedAt),
              muted: true,
            },
            {
              key: "actions",
              header: <span className="sr-only">{t("feed.members.actions")}</span>,
              align: "right",
              render: (row) => (
                <Button
                  variant="danger-ghost"
                  onClick={() => {
                    end.reset();
                    setEnding(row);
                  }}
                >
                  {t("feed.members.end")}
                </Button>
              ),
            },
          ]}
          rows={[...links.data.links]}
        />
      ) : null}
      <Dialog
        open={ending !== undefined}
        tone="danger"
        title={t("feed.members.confirmTitle", { displayName: ending?.displayName ?? "" })}
        description={t("feed.members.confirmBody", { displayName: ending?.displayName ?? "" })}
        closeLabel={t("feed.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("feed.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={end.isPending}
              onClick={() => {
                if (ending === undefined) return;
                end.mutate(ending.memberId, {
                  onSuccess: () => {
                    toast.show({
                      tone: "success",
                      title: t("feed.members.done", { displayName: ending.displayName }),
                    });
                  },
                  onSettled: close,
                });
              }}
            >
              {t("feed.members.confirm")}
            </Button>
          </>
        }
      />
    </FeedGroup>
  );
}
