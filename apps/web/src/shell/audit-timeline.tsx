import type { AuditEntry, AuditOutcome } from "@nothomealone/contracts";
import {
  Badge,
  Timeline,
  type IconName,
  type TimelineGroup,
  type TimelineItem,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDuration, formatSize } from "./units.ts";

interface AuditTimelineProps {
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
} as const satisfies Record<AuditOutcome, TimelineItem["tone"]>;

/** The node's tone: a plain success stays neutral, so failures and refusals stand out. */
const nodeTone = {
  succeeded: "neutral",
  failed: "danger",
  refused: "warning",
} as const satisfies Record<AuditOutcome, TimelineItem["tone"]>;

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
      return "link";
    case "module.switched":
      return "layout-dashboard";
    case "settings.changed":
      return "settings";
    case "session.ended":
      return "monitor";
    case "member.profile-changed":
    case "member.avatar-changed":
      return "user";
    case "member.email-changed":
      return "mail";
    case "member.removed":
      return "user-x";
    case "member.permissions-changed":
      return "layout-dashboard";
    case "admin.reset":
      return "shield";
    case "update.requested":
    case "update.finished":
      return "refresh-cw";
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

/** The local day of a time, such as `2026-12-12`, which groups the entries. */
function dayOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

/**
 * Security events grouped by day, newest first: each with its time, what happened, its outcome,
 * who did it and to whom, and the address and device it came from.
 */
export function AuditTimeline({
  entries,
  memberName,
  moduleName,
  showPeople = true,
}: AuditTimelineProps) {
  const { t, i18n } = useTranslation("accounts");
  const language = i18n.language;
  const timeFormat = new Intl.DateTimeFormat(language, { timeStyle: "medium" });
  const dayFormat = new Intl.DateTimeFormat(language, { dateStyle: "full" });
  const momentFormat = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  // Read once: "Today" and "Yesterday" stay as the page first showed them.
  const [now] = useState(() => new Date());
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  function headingOf(day: string, date: Date): string {
    if (day === today) return t("audit.today");
    if (day === yesterday) return t("audit.yesterday");
    return dayFormat.format(date);
  }

  function actorOf(entry: AuditEntry): string {
    if (entry.actor.kind === "member") return nameOrUnknown(entry.actor.memberId);
    return t(`audit.actors.${entry.actor.kind}`);
  }

  function nameOrUnknown(memberId: string | null): string {
    const name = memberId === null ? undefined : memberName(memberId);
    return name ?? t("audit.actors.unknownMember");
  }

  const groups: TimelineGroup[] = [];
  for (const entry of entries) {
    const at = new Date(entry.at);
    const day = dayOf(at);
    let group = groups.at(-1);
    if (group?.id !== day) {
      group = { id: day, heading: headingOf(day, at), items: [] };
      groups.push(group);
    }
    group.items.push({
      id: entry.id,
      title: <span className="font-semibold text-foreground">{titleOf(entry, t)}</span>,
      time: timeFormat.format(at),
      dateTime: entry.at,
      icon: iconOf(entry),
      tone: nodeTone[entry.outcome],
      description: detailsOf(entry, t, {
        language,
        moment: (iso) => momentFormat.format(new Date(iso)),
        moduleName,
        duration: (minutes) => formatDuration(minutes, language),
      }),
      meta: (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-muted-foreground">
          <Badge tone={outcomeTone[entry.outcome]}>{t(`audit.outcomes.${entry.outcome}`)}</Badge>
          {showPeople ? <span>{t("audit.by", { name: actorOf(entry) })}</span> : null}
          {showPeople && entry.targetMemberId !== null ? (
            <span>{t("audit.target", { name: nameOrUnknown(entry.targetMemberId) })}</span>
          ) : null}
          {entry.ip === null ? null : (
            <span className="break-all">{t("audit.ip", { ip: entry.ip })}</span>
          )}
          {entry.userAgent === null ? null : (
            <span className="min-w-0 break-words">
              {t("audit.device", { userAgent: entry.userAgent })}
            </span>
          )}
        </div>
      ),
    });
  }
  for (const group of groups) {
    group.description = t("audit.eventCount", { count: group.items.length });
  }

  return <Timeline groups={groups} />;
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
      }
      return undefined;
    }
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
    case "member.email-changed":
      return t(`audit.details.emailChange.${entry.details.change}`);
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
        entry.details.method === "passkey" ? t("audit.details.withPasskey") : undefined,
        entry.details.secondFactor === undefined
          ? undefined
          : t(`audit.details.signedInWith.${entry.details.secondFactor}`),
        entry.details.sharedDevice ? t("audit.details.signedInOnSharedDevice") : undefined,
      ].filter((line) => line !== undefined);
      return lines.length === 0 ? undefined : lines.join(" ");
    }
    case "sign-in.failed":
    case "sign-in.confirmed":
      return entry.details.method === "passkey" ? t("audit.details.withPasskey") : undefined;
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
    default:
      return undefined;
  }
}
