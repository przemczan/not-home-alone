import type { AuditEntry, AuditOutcome } from "@nothomealone/contracts";
import { Badge, Icon, cn, type BadgeProps, type IconName } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { localDay, useFormatDay } from "./format-moment.ts";
import { formatDuration, formatSize } from "./units.ts";

interface AuditRowsProps {
  /** The entries, newest first. */
  readonly entries: readonly AuditEntry[];
  /** The name of a member by their id, or undefined when no member has it. */
  readonly memberName: (memberId: string) => string | undefined;
  /** The name of a module by its key. */
  readonly moduleName: (key: string) => string;
  /** Whether each entry says who did it and to whom: the member's own history leaves it out. */
  readonly showPeople?: boolean | undefined;
}

const outcomeTone = {
  succeeded: "success",
  failed: "danger",
  refused: "warning",
} as const satisfies Record<AuditOutcome, NonNullable<BadgeProps["tone"]>>;

function iconOf(entry: AuditEntry): IconName {
  switch (entry.type) {
    case "sign-in.account-locked":
      return "lock";
    case "sign-in.confirmed":
      return "key-round";
    case "sign-out":
      return "log-out";
    case "setup-link.issued":
    case "setup-link.used":
    case "connection.made":
    case "connection.changed":
    case "connection.token-replaced":
    case "connection.ended":
    case "webhook.made":
    case "webhook.changed":
    case "webhook.secret-replaced":
    case "webhook.ended":
      return "link";
    case "module.switched":
      return "layout-dashboard";
    case "settings.changed":
      return "settings";
    case "session.ended":
      return "monitor";
    case "app-sign-in.code-issued":
    case "app-sign-in.code-reused":
      return "smartphone";
    case "member.profile-changed":
    case "member.avatar-changed":
      return "user";
    case "member.email-changed":
    case "member.email-confirmation-requested":
      return "mail";
    case "member.removed":
      return "user-x";
    case "member.permissions-changed":
      return "layout-dashboard";
    case "admin.reset":
      return "shield";
    case "update.requested":
    case "update.finished":
    case "update.branch-switched":
      return "refresh-cw";
    case "location.history-deleted":
    case "chat.history-cleared":
      return "trash-2";
    case "second-factor.added":
    case "second-factor.removed":
    case "passkey.renamed":
    case "recovery-codes.generated":
    case "recovery-code.used":
      return "key-round";
    default:
      return "log-in";
  }
}

/**
 * What happened, as the entry's title: its event's name, or a closer one where its details tell,
 * such as which kind of second factor was added.
 */
function titleOf(entry: AuditEntry, t: TFunction<"accounts">): string {
  switch (entry.type) {
    case "second-factor.added":
      return t(`audit.titles.${entry.details.kind}-added`);
    case "second-factor.removed":
      return t(`audit.titles.${entry.details.kind}-removed`);
    case "sign-in.confirmed":
      // Confirmed without the password: with a passkey or a provider.
      return entry.details.method === undefined || entry.details.method === "password"
        ? t("audit.events.sign-in.confirmed")
        : t("audit.titles.sign-in-confirmed");
    default:
      return t(`audit.events.${entry.type}`);
  }
}

/** The tile's look: a sign-in that worked is green, a failure red, a refusal amber, the rest plain. */
const toneClasses = {
  success: "bg-success-subtle text-success-foreground",
  danger: "bg-destructive-subtle text-destructive-text",
  warning: "bg-warning-subtle text-warning-foreground",
  neutral: "bg-muted text-subtle-foreground",
} as const;

function toneOf(entry: AuditEntry): keyof typeof toneClasses {
  if (entry.outcome === "failed") return "danger";
  if (entry.outcome === "refused") return "warning";
  return entry.type === "sign-in.succeeded" || entry.type === "sign-in.confirmed"
    ? "success"
    : "neutral";
}

/** The entries of one local day, under its heading. */
interface DayGroup {
  readonly day: string;
  readonly heading: string;
  readonly entries: AuditEntry[];
}

/**
 * Security events as the rows of a list card, grouped by day under a muted heading, newest first:
 * each with an icon and its name (never colour alone), its outcome, who did it and to whom, the
 * address and device it came from, and its time on the right.
 */
export function AuditRows({ entries, memberName, moduleName, showPeople = true }: AuditRowsProps) {
  const { t, i18n } = useTranslation("accounts");
  const language = i18n.language;
  const timeFormat = new Intl.DateTimeFormat(language, { timeStyle: "short" });
  const momentFormat = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  // Read once: "Today" and "Yesterday" stay as the page first showed them.
  const [now] = useState(() => new Date());
  const formatDay = useFormatDay(now);

  function actorOf(entry: AuditEntry): string {
    if (entry.actor.kind === "member") return nameOrUnknown(entry.actor.memberId);
    return t(`audit.actors.${entry.actor.kind}`);
  }

  function nameOrUnknown(memberId: string | null): string {
    const name = memberId === null ? undefined : memberName(memberId);
    return name ?? t("audit.actors.unknownMember");
  }

  const groups: DayGroup[] = [];
  for (const entry of entries) {
    const at = new Date(entry.at);
    const day = localDay(at);
    let group = groups.at(-1);
    if (group?.day !== day) {
      group = { day, heading: formatDay(at), entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }

  return (
    <div className="flex min-w-0 flex-col">
      {groups.map((group) => (
        <DaySection key={group.day} heading={group.heading}>
          {group.entries.map((entry) => {
            const description = detailsOf(entry, t, {
              language,
              moment: (iso) => momentFormat.format(new Date(iso)),
              moduleName,
              duration: (minutes) => formatDuration(minutes, language),
            });
            return (
              <li
                key={entry.id}
                className="flex min-h-row min-w-0 items-start gap-3 border-t border-solid border-border px-4 py-3 md:px-5"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-10 flex-none place-items-center rounded-md",
                    toneClasses[toneOf(entry)],
                  )}
                >
                  <Icon name={iconOf(entry)} size={20} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="type-body font-semibold break-words text-foreground">
                      {titleOf(entry, t)}
                    </span>
                    <Badge tone={outcomeTone[entry.outcome]}>
                      {t(`audit.outcomes.${entry.outcome}`)}
                    </Badge>
                  </span>
                  {description === undefined ? null : (
                    <span className="type-body-sm break-words text-foreground">{description}</span>
                  )}
                  <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 type-body-sm text-muted-foreground">
                    {showPeople ? <span>{t("audit.by", { name: actorOf(entry) })}</span> : null}
                    {showPeople && entry.targetMemberId !== null ? (
                      <span>
                        {t("audit.target", { name: nameOrUnknown(entry.targetMemberId) })}
                      </span>
                    ) : null}
                    {entry.ip === null ? null : (
                      <span className="break-all">{t("audit.ip", { ip: entry.ip })}</span>
                    )}
                    {entry.userAgent === null ? null : (
                      <span className="min-w-0 break-words">
                        {t("audit.device", { userAgent: entry.userAgent })}
                      </span>
                    )}
                  </span>
                </div>
                <time
                  dateTime={entry.at}
                  className="flex-none pt-0.5 type-body-sm text-subtle-foreground tabular-nums"
                >
                  {timeFormat.format(new Date(entry.at))}
                </time>
              </li>
            );
          })}
        </DaySection>
      ))}
    </div>
  );
}

/** One day's rows: a region named by its muted heading. */
function DaySection({
  heading,
  children,
}: {
  readonly heading: string;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 border-t border-solid border-border first:border-t-0"
    >
      <h3
        id={headingId}
        className="m-0 bg-muted px-4 py-2 type-caption font-semibold text-subtle-foreground md:px-5"
      >
        {heading}
      </h3>
      <ul className="m-0 flex list-none flex-col p-0">{children}</ul>
    </section>
  );
}

interface DetailsFormat {
  readonly language: string;
  /** A time written to read, such as "12 Dec 2026, 10:00". */
  readonly moment: (iso: string) => string;
  readonly moduleName: (key: string) => string;
  /** A number of minutes written to read, such as "30 days" or "1 hour 30 minutes". */
  readonly duration: (minutes: number) => string;
}

/** One kind of device's lifetimes, such as "30 days unused, 180 days at most". */
function formatLifetime(
  idleMinutes: number,
  maxMinutes: number,
  t: TFunction<"accounts">,
  duration: (minutes: number) => string,
): string {
  return t("audit.details.lifetime", { idle: duration(idleMinutes), max: duration(maxMinutes) });
}

/** A side of an email settings change: "off", or the mail server as "host:port". */
function formatMailServer(
  values: { readonly host: string | null; readonly port: number | null },
  t: TFunction<"accounts">,
): string {
  return values.host === null || values.port === null
    ? t("audit.details.mailServer.off")
    : `${values.host}:${values.port}`;
}

/**
 * How a sign-in was made, when it says more than a password: a passkey, the app's code or the app
 * with the phone's Google account.
 */
function signInMethodDetail(
  method: "password" | "sso" | "passkey" | "app-code" | "google-account" | undefined,
  t: TFunction<"accounts">,
): string | undefined {
  if (method === "passkey") return t("audit.details.withPasskey");
  if (method === "app-code") return t("audit.details.withAppCode");
  if (method === "google-account") return t("audit.details.withGoogleAccount");
  return undefined;
}

/** A line on what the event changed or why it was refused, for the events that say more. */
function detailsOf(
  entry: AuditEntry,
  t: TFunction<"accounts">,
  format: DetailsFormat,
): string | undefined {
  switch (entry.type) {
    case "sign-in.rate-limited":
      return `${t(`audit.details.rateLimited.${entry.details.limit}`)} ${t(
        "audit.details.retryAfter",
        { seconds: entry.details.retryAfterSeconds },
      )}`;
    case "sign-in.account-locked":
      return t("audit.details.lockedUntil", { time: format.moment(entry.details.lockedUntil) });
    case "setup-link.issued": {
      // A reset admin's link says so; otherwise why it was issued: first admin, new member, reset.
      const why =
        entry.details.purpose === "admin-reset"
          ? t("audit.details.setupLink.admin-reset")
          : t(`audit.details.setupLink.reasons.${entry.details.reason}`);
      return `${why} ${t("audit.details.setupLink.expires", {
        time: format.moment(entry.details.expiresAt),
      })}`;
    }
    case "setup-link.used":
      return t(`audit.details.setupLink.${entry.details.purpose}`);
    case "module.switched":
      return t(entry.details.on ? "audit.details.moduleOn" : "audit.details.moduleOff", {
        module: format.moduleName(entry.details.module),
      });
    case "settings.changed": {
      const change = entry.details;
      switch (change.setting) {
        case "files":
          return t("audit.details.settings.files", {
            beforeSize: formatSize(change.before.sizeLimitBytes, format.language),
            afterSize: formatSize(change.after.sizeLimitBytes, format.language),
            beforeReserve: formatSize(change.before.freeSpaceReserveBytes, format.language),
            afterReserve: formatSize(change.after.freeSpaceReserveBytes, format.language),
          });
        case "audit-retention":
          return t("audit.details.settings.audit-retention", {
            before: change.before.days,
            after: change.after.days,
          });
        case "sign-in-limits":
          return t("audit.details.settings.sign-in-limits", {
            beforeMinute: change.before.failuresPerMinute,
            afterMinute: change.after.failuresPerMinute,
            beforeHour: change.before.failuresPerHour,
            afterHour: change.after.failuresPerHour,
          });
        case "session-lifetimes":
          return t("audit.details.settings.session-lifetimes", {
            ownBefore: formatLifetime(
              change.before.ownIdleMinutes,
              change.before.ownMaxMinutes,
              t,
              format.duration,
            ),
            ownAfter: formatLifetime(
              change.after.ownIdleMinutes,
              change.after.ownMaxMinutes,
              t,
              format.duration,
            ),
            sharedBefore: formatLifetime(
              change.before.sharedIdleMinutes,
              change.before.sharedMaxMinutes,
              t,
              format.duration,
            ),
            sharedAfter: formatLifetime(
              change.after.sharedIdleMinutes,
              change.after.sharedMaxMinutes,
              t,
              format.duration,
            ),
          });
        case "family":
          return t("audit.details.settings.family", {
            beforeName: change.before.name ?? t("audit.details.noFamilyName"),
            afterName: change.after.name ?? t("audit.details.noFamilyName"),
            beforeTimeZone: change.before.timeZone,
            afterTimeZone: change.after.timeZone,
          });
        case "email": {
          // Never a password: only whether one is saved, and whether a new one was.
          const password = (set: boolean) =>
            t(
              set
                ? "audit.details.mailServer.passwordSet"
                : "audit.details.mailServer.passwordNotSet",
            );
          const afterPassword = password(change.after.passwordSet);
          return t("audit.details.settings.email", {
            before: formatMailServer(change.before, t),
            after: formatMailServer(change.after, t),
            beforePassword: password(change.before.passwordSet),
            afterPassword: change.passwordChanged
              ? `${afterPassword} ${t("audit.details.mailServer.newPassword")}`
              : afterPassword,
          });
        }
        case "ai-provider": {
          // Never a key: only whether one is saved, and whether a new one was.
          const summary = (provider: typeof change.before, isNewKey: boolean) => {
            if (provider.kind === null) return t("audit.details.aiProvider.none");
            const modules = [
              ...(provider.calendar ? ["calendar"] : []),
              ...(provider.shoppingList ? ["shopping-list"] : []),
              ...(provider.tasks ? ["tasks"] : []),
            ].map(format.moduleName);
            const key = isNewKey ? "newKey" : provider.keySet ? "keySet" : "keyNotSet";
            return t("audit.details.aiProvider.summary", {
              provider: provider.address ?? t("audit.details.aiProvider.claude"),
              model: provider.model ?? "",
              details: [
                t(provider.on ? "audit.details.aiProvider.on" : "audit.details.aiProvider.off"),
                ...(provider.homeNetwork ? [t("audit.details.aiProvider.homeNetwork")] : []),
                t(`audit.details.aiProvider.${key}`),
                modules.length === 0
                  ? t("audit.details.aiProvider.noModules")
                  : t("audit.details.aiProvider.modules", { modules: modules.join(", ") }),
                ...(provider.childrenMayUse ? [t("audit.details.aiProvider.children")] : []),
              ].join(", "),
            });
          };
          return t("audit.details.settings.ai-provider", {
            before: summary(change.before, false),
            after: summary(change.after, change.keyChanged),
          });
        }
        case "files-folder":
          return t("audit.details.settings.files-folder", {
            before: change.before.folder,
            after: change.after.folder,
          });
        case "backup-retention":
          return t("audit.details.settings.backup-retention", {
            beforeDailyAndManual: change.before.dailyAndManual,
            afterDailyAndManual: change.after.dailyAndManual,
            beforePreUpdate: change.before.preUpdate,
            afterPreUpdate: change.after.preUpdate,
            beforePreRestore: change.before.preRestore,
            afterPreRestore: change.after.preRestore,
            beforeArchives: change.before.archives,
            afterArchives: change.after.archives,
          });
        case "assistants": {
          const summary = ({ allowed, modules }: typeof change.before) =>
            t(
              allowed ? "audit.details.assistants.allowed" : "audit.details.assistants.notAllowed",
              {
                modules:
                  modules.map(format.moduleName).join(", ") || t("audit.details.assistants.none"),
              },
            );
          return t("audit.details.settings.assistants", {
            before: summary(change.before),
            after: summary(change.after),
          });
        }
      }
      return undefined;
    }
    case "connection.made":
    case "connection.changed":
    case "connection.token-replaced":
    case "connection.ended":
      return t("audit.details.connection", { name: entry.details.name });
    case "webhook.made":
    case "webhook.changed":
    case "webhook.secret-replaced":
    case "webhook.ended":
      return t("audit.details.webhook", { name: entry.details.name });
    case "admin.reset":
      return `${t("audit.details.adminReset.reset", {
        parts: entry.details.reset
          .map((part) => t(`audit.details.adminReset.parts.${part}`))
          .join(", "),
      })} ${t("audit.details.adminReset.sessionsEnded", { count: entry.details.sessionsEnded })}`;
    case "session.ended":
      return entry.details.reason === "ended-all"
        ? t("audit.details.sessionEnded.ended-all", { count: entry.details.count })
        : t(
            entry.details.sharedDevice
              ? "audit.details.sessionEnded.sharedDevice"
              : "audit.details.sessionEnded.ownDevice",
          );
    case "member.profile-changed": {
      const fields = entry.details.fields
        .map((field) => t(`audit.details.profileFields.${field}`))
        .join(", ");
      const { username } = entry.details;
      const changed = t("audit.details.profileChanged", { fields });
      return username === undefined
        ? changed
        : `${changed} ${t("audit.details.usernameChanged", username)}`;
    }
    // Never the address, nor the link.
    case "member.email-changed": {
      const change = t(`audit.details.emailChange.${entry.details.change}`);
      return entry.details.via === undefined
        ? change
        : `${change} ${t(`audit.details.emailVia.${entry.details.via}`)}`;
    }
    case "member.email-confirmation-requested":
      return t(
        entry.details.sent
          ? "audit.details.emailConfirmation.sent"
          : "audit.details.emailConfirmation.notSent",
      );
    case "member.removed":
      return [
        t(`audit.details.memberRemoved.${entry.details.by}`),
        t("audit.details.memberRemoved.sessionsEnded", { count: entry.details.sessionsEnded }),
        t("audit.details.memberRemoved.filesRemoved", { count: entry.details.filesRemoved }),
      ].join(" ");
    case "member.avatar-changed":
      return t(`audit.details.avatarChange.${entry.details.change}`);
    case "member.permissions-changed":
      return t("audit.details.permissionsChanged", {
        changes: entry.details.changes
          .map(({ module, before, after }) =>
            t("audit.details.permissionChange", {
              module: format.moduleName(module),
              before: t(`audit.details.permissions.${before}`),
              after: t(`audit.details.permissions.${after}`),
            }),
          )
          .join("; "),
      });
    case "sign-in.succeeded": {
      const lines = [
        signInMethodDetail(entry.details.method, t),
        entry.details.secondFactor === undefined
          ? undefined
          : t(`audit.details.signedInWith.${entry.details.secondFactor}`),
        entry.details.sharedDevice ? t("audit.details.signedInOnSharedDevice") : undefined,
      ].filter((line) => line !== undefined);
      return lines.length === 0 ? undefined : lines.join(" ");
    }
    case "sign-in.failed":
    case "sign-in.confirmed":
      return signInMethodDetail(entry.details.method, t);
    // The app link only: never the code, nor its challenge.
    case "app-sign-in.code-issued":
      return t("audit.details.appSignIn.codeIssued", { redirectUri: entry.details.redirectUri });
    case "app-sign-in.code-reused":
      return t(
        entry.details.sessionId === null
          ? "audit.details.appSignIn.codeReusedEndedAlready"
          : "audit.details.appSignIn.codeReused",
      );
    case "member.admin-unmarked":
      return entry.details.recoveryCodesDeleted === true
        ? t("audit.details.recoveryCodesDeleted")
        : undefined;
    case "sign-in.second-factor-failed": {
      const how = t(`audit.details.secondFactorFailed.${entry.details.method}`);
      return entry.details.challengeVoided
        ? `${how} ${t("audit.details.secondFactorFailed.voided")}`
        : how;
    }
    case "password.changed": {
      const how = t(`audit.details.passwordChanged.${entry.details.reason}`);
      const { sessionsEnded } = entry.details;
      return sessionsEnded === undefined
        ? how
        : `${how} ${t("audit.details.otherSessionsEnded", { count: sessionsEnded })}`;
    }
    case "recovery-codes.generated":
      return t(`audit.details.recoveryCodesGenerated.${entry.details.reason}`);
    case "recovery-code.used":
      return t("audit.details.recoveryCodesLeft", { count: entry.details.remaining });
    case "update.requested":
      return t("audit.details.update.versions", {
        from: entry.details.fromVersion,
        to: entry.details.toVersion,
      });
    case "update.finished": {
      const { fromVersion, toVersion, result, reason } = entry.details;
      return [
        t("audit.details.update.versions", { from: fromVersion, to: toVersion }),
        t(`audit.details.update.results.${result}`, { from: fromVersion }),
        reason === null ? undefined : t(`audit.details.update.reasons.${reason}`),
      ]
        .filter((line) => line !== undefined)
        .join(" ");
    }
    case "update.branch-switched":
      return t("audit.details.update.branches", {
        from: entry.details.fromBranch,
        to: entry.details.toBranch,
      });
    default:
      return undefined;
  }
}
