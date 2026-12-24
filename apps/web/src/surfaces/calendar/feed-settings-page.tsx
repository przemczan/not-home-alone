import type {
  CalendarFeedLink,
  MadeCalendarFeedLink,
  MemberCalendarFeedLink,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  Dialog,
  Icon,
  PageHeader,
  PageLayout,
  Section,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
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
import { MadeLinkDialog } from "./made-link-dialog.tsx";
import { OutsideCalendarsSection } from "./outside-calendars-section.tsx";

/**
 * The calendar's settings at `/calendar/settings`: the outside calendars, the member's phone
 * calendar feed, and for an admin every member's feed link.
 */
export function CalendarSettingsPage() {
  const { t } = useTranslation("calendar");
  const session = useSession();
  const admin = session.data?.signedIn === true && actsAsAdmin(session.data.member);
  return (
    <PageLayout>
      <PageHeader back={<BackLink />} title={t("feed.pageTitle")} />
      <OutsideCalendarsSection />
      <PhoneCalendarSection />
      {admin ? <MemberFeedLinksSection /> : null}
    </PageLayout>
  );
}

/** Makes a link, first or new, which then opens in the made-link dialog. */
type MakeLink = (onlyTakingPart: boolean, options?: { readonly onSettled?: () => void }) => void;

/**
 * Subscribing a phone's calendar app: no link yet, or one made earlier. A link just made opens in
 * a dialog over the card, which by then shows the link as active.
 */
export function PhoneCalendarSection() {
  const { t } = useTranslation("calendar");
  const link = useMyCalendarFeedLink();
  // Held here, not in the cards: making the first link swaps NoLink for ExistingLink before the
  // mutation settles, and React Query drops the callbacks of a mutate whose component unmounted.
  const make = useMakeCalendarFeedLink();
  const [made, setMade] = useState<MadeCalendarFeedLink | undefined>(undefined);
  const mine = link.data?.link ?? null;
  const makeLink: MakeLink = (onlyTakingPart, options) => {
    make.mutate(onlyTakingPart, { onSuccess: setMade, ...options });
  };
  return (
    <Section title={t("feed.title")} description={t("feed.intro")}>
      {link.isError ? <Alert tone="danger">{t("feed.loadFailed")}</Alert> : null}
      {link.isSuccess ? (
        mine === null ? (
          <NoLink make={make} onMake={makeLink} />
        ) : (
          <ExistingLink link={mine} make={make} onMake={makeLink} />
        )
      ) : null}
      {made !== undefined ? (
        <MadeLinkDialog
          key={made.url}
          made={made}
          onDone={() => {
            setMade(undefined);
          }}
        />
      ) : null}
    </Section>
  );
}

function errorText(error: unknown, t: TFunction<"calendar">): string {
  return t(commonErrorKey(error), { ns: "common" });
}

/** The state of making a link, which the section holds for both cards. */
type MakeState = Pick<
  ReturnType<typeof useMakeCalendarFeedLink>,
  "isPending" | "isError" | "error" | "reset"
>;

function NoLink({ make, onMake }: { readonly make: MakeState; readonly onMake: MakeLink }) {
  const { t } = useTranslation("calendar");
  const [onlyTakingPart, setOnlyTakingPart] = useState(false);
  return (
    <Card
      padding="sm"
      footer={
        <Button
          iconLeft={<Icon name="link" size={14} />}
          loading={make.isPending}
          onClick={() => {
            onMake(onlyTakingPart);
          }}
        >
          {t("feed.make")}
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <Switch
          label={t("feed.onlyTakingPart")}
          description={t("feed.onlyTakingPartHint")}
          checked={onlyTakingPart}
          onChange={setOnlyTakingPart}
        />
        {make.isError ? <Alert tone="danger">{errorText(make.error, t)}</Alert> : null}
      </div>
    </Card>
  );
}

function ExistingLink({
  link,
  make,
  onMake,
}: {
  readonly link: CalendarFeedLink;
  readonly make: MakeState;
  readonly onMake: MakeLink;
}) {
  const { t } = useTranslation("calendar");
  const formatMoment = useFormatMoment();
  const toast = useToast();
  const set = useSetMyCalendarFeedLink();
  const turnOff = useTurnOffCalendarFeed();
  return (
    <Card padding="none">
      <div className="flex min-w-0 flex-col gap-4 p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 flex-none place-items-center rounded-sm bg-success-subtle text-success-foreground">
            <Icon name="link" size={16} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 className="m-0 flex flex-wrap items-center gap-2 type-body font-semibold text-foreground">
              {t("feed.address")}
              <Badge tone="success" size="sm">
                {t("feed.active")}
              </Badge>
            </h3>
            <p className="m-0 type-body-sm text-muted-foreground">
              {link.lastFetchedAt === null
                ? t("feed.madeNever", { createdAt: formatMoment(link.createdAt) })
                : t("feed.madeFetched", {
                    createdAt: formatMoment(link.createdAt),
                    lastFetchedAt: formatMoment(link.lastFetchedAt),
                  })}
            </p>
          </div>
        </div>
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
      </div>
      <div className="flex min-w-0 flex-col border-t border-solid border-border">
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
              onMake(link.onlyTakingPart, { onSettled: close });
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
    </Card>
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
    <Section title={t("feed.members.title")} description={t("feed.members.intro")}>
      {/* Flush, and min-w-0 so on a phone the table scrolls sideways inside the card rather than widening the page. */}
      <Card padding="none" className="min-w-0">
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
              <p className="m-0 py-4 type-body-sm text-muted-foreground">
                {t("feed.members.empty")}
              </p>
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
      </Card>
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
    </Section>
  );
}
