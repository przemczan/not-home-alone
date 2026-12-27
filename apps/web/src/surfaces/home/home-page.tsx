import {
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  cn,
  type IconName,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useModules } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { OpenModulesLink } from "../../shell/module-gate.tsx";
import { moduleDestination, todayDestination } from "../../shell/navigation.ts";
import { surfacePath, visibleSurfaces, type WebSurface } from "../../shell/surfaces.ts";
import { UnreadBadge, useUnreadCounts } from "../../shell/unread-counts.tsx";
import { JustSayItCard } from "./just-say-it/just-say-it-card.tsx";

/**
 * Today (docs/modules/spec.md#today-cards): a greeting with the date, "Just say it" for a member who
 * may use it, then the Today card of each module the member sees that brings one, in the
 * navigation's order, then a link card for each of the others, with the unread count the navigation
 * shows. It imports no module: each card is its surface's `todayCard`, so a module switched off or
 * set to none drops out with its surface.
 */
export function HomePage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const modules = useModules();
  const signedIn = session.data?.signedIn === true ? session.data : undefined;
  // As the navigation: the modules kept in the offline copy show the cards offline too.
  const shown = modules.data === undefined ? [] : visibleSurfaces(surfaces, modules.data.modules);
  const withCard = shown.flatMap((surface) =>
    surface.todayCard === undefined ? [] : [{ surface, TodayCard: surface.todayCard }],
  );
  const withoutCard = shown.filter((surface) => surface.todayCard === undefined);
  // The link cards' counts; a module's own card shows what is unread in it.
  const unreadCounts = useUnreadCounts(withoutCard.map(moduleDestination));

  // The day where the family lives, as its calendar counts days; read once, as the page opens.
  const [now] = useState(() => new Date());
  const date = new Intl.DateTimeFormat(i18n.language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(signedIn === undefined ? {} : { timeZone: signedIn.family.timeZone }),
  }).format(now);

  return (
    <PageLayout>
      <PageHeader
        title={t(todayDestination.labelKey)}
        description={
          signedIn === undefined
            ? undefined
            : t("home.greeting", { name: signedIn.member.displayName, date })
        }
      />
      {modules.data === undefined ? (
        modules.isError ? (
          <ErrorState
            title={t("modules.loadFailed")}
            description={t(commonErrorKey(modules.error))}
            retryLabel={t("settings.states.tryAgain")}
            retrying={modules.isFetching}
            onRetry={() => {
              void modules.refetch();
            }}
          />
        ) : (
          <LoadingState
            label={t("modules.loading")}
            slowMessage={t("settings.states.slow")}
            className="p-0"
          />
        )
      ) : shown.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="power"
            title={t("home.allOff.title")}
            description={t("home.allOff.body")}
            action={
              signedIn !== undefined && actsAsAdmin(signedIn.member) ? (
                <OpenModulesLink />
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          <JustSayItCard />
          {withCard.length === 0 ? null : (
            <ul
              aria-label={t("home.cardsLabel")}
              className="m-0 grid list-none grid-cols-1 gap-3 p-0 lg:grid-cols-2"
            >
              {withCard.map(({ surface, TodayCard }) => (
                <li key={surface.key} className="flex min-w-0 flex-col">
                  <TodayCard module={{ path: surfacePath(surface), icon: surface.navIcon }} />
                </li>
              ))}
            </ul>
          )}
          {withoutCard.length === 0 ? null : (
            <ul
              aria-label={t("home.modulesLabel")}
              className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3"
            >
              {withoutCard.map((surface) => {
                const destination = moduleDestination(surface);
                return (
                  <li key={destination.id} className="flex min-w-0">
                    <ModuleCard
                      path={destination.path}
                      icon={destination.icon}
                      name={t(destination.labelKey)}
                      summary={surface.summaryKey === undefined ? undefined : t(surface.summaryKey)}
                      unread={unreadCounts.get(destination.id)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </PageLayout>
  );
}

interface ModuleCardProps {
  readonly path: string;
  readonly icon: IconName;
  readonly name: string;
  readonly summary: string | undefined;
  readonly unread: number | undefined;
}

/**
 * A module's card on Today, the whole card its link: its icon, name with the unread count, one
 * line about it and a chevron. Hover raises it and nudges the chevron; a press sinks it slightly.
 */
function ModuleCard({ path, icon, name, summary, unread }: ModuleCardProps) {
  // Named by the module and its count alone; the line about it describes it.
  const nameId = useId();
  const summaryId = useId();
  return (
    <Link
      to={path}
      aria-labelledby={nameId}
      aria-describedby={summary === undefined ? undefined : summaryId}
      className={cn(
        "group flex min-h-18 w-full min-w-0 items-center gap-3.5 rounded-lg border border-solid border-border bg-card py-3 pr-3 pl-3.5 text-foreground no-underline shadow-sm md:min-h-21 md:py-4 md:pr-3.5 md:pl-4",
        "cursor-pointer transition duration-fast ease-out hover:border-border-strong hover:shadow-md active:scale-99 active:bg-accent motion-reduce:active:scale-100",
      )}
    >
      <span className="grid size-11 flex-none place-items-center rounded-md bg-brand-subtle text-brand-subtle-foreground">
        <Icon name={icon} size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={nameId} className="flex min-w-0 items-center gap-2">
          <span className="truncate type-card-title">{name}</span>
          <UnreadBadge count={unread} />
        </span>
        {summary === undefined ? null : (
          <span id={summaryId} className="type-body-sm text-muted-foreground">
            {summary}
          </span>
        )}
      </span>
      <Icon
        name="chevron-right"
        size={16}
        className="text-subtle-foreground transition-transform duration-fast ease-out group-hover:translate-x-0.5 group-hover:text-foreground"
      />
    </Link>
  );
}
