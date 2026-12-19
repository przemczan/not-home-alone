import {
  AUDIT_RETENTION_DAYS_MAX,
  AUDIT_RETENTION_DAYS_MIN,
  auditEventAreas,
  auditEventTypes,
  auditOutcomes,
  isInAuditArea,
  type AuditOutcome,
  type SecuritySettings,
} from "@nothomealone/contracts";
import {
  Button,
  Card,
  Field,
  Input,
  Section,
  Select,
  useToast,
  type SelectOption,
} from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuditLog, type AuditLogFilters } from "../../api/audit-log.ts";
import { useMembers } from "../../api/members.ts";
import { useChangeSecuritySettings, useSecuritySettings } from "../../api/security-settings.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { memberName } from "../../shell/member-name.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { AuditEntriesList } from "../../shell/audit-entries-list.tsx";
import { checkWholeNumber, securitySaveError } from "./security-settings-form.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/** Settings › Audit log: an admin reads the security events, with filters, and sets how long they're kept. */
export function AuditLogSettingsPage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  return (
    <AdminGate>
      <AuditLog surfaces={surfaces} />
    </AdminGate>
  );
}

function AuditLog({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const settings = useSecuritySettings();
  return (
    <SettingsLayout current="audit-log" intro={t("settings.auditLog.intro")}>
      {/* Retention first, short, so it isn't under a page or more of events. */}
      {settings.isSuccess ? (
        <Retention settings={settings.data} />
      ) : (
        <SettingsLoadState
          title={t("settings.auditLog.retention.title")}
          description={t("settings.auditLog.retention.description")}
          query={settings}
          loadFailed={t("settings.auditLog.retention.loadFailed")}
          rows={1}
        />
      )}
      <AuditEvents surfaces={surfaces} />
    </SettingsLayout>
  );
}

/** The filters as the form holds them; an empty string is "any". */
interface FilterFields {
  /** `type:<event type>`, `area:<area>`, or empty. */
  readonly event: string;
  readonly memberId: string;
  readonly outcome: string;
  /** Days as `YYYY-MM-DD`, from a date input. */
  readonly from: string;
  readonly to: string;
}

const noFilters: FilterFields = { event: "", memberId: "", outcome: "", from: "", to: "" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The start of a local day, as an ISO time; `daysLater` moves it on. */
function startOfDay(day: string, daysLater = 0): string | undefined {
  if (!DAY.test(day)) return undefined;
  const [year, month, date] = day.split("-").map(Number);
  if (year === undefined || month === undefined || date === undefined) return undefined;
  const start = new Date(year, month - 1, date + daysLater);
  return Number.isNaN(start.getTime()) ? undefined : start.toISOString();
}

function isOutcome(value: string): value is AuditOutcome {
  return (auditOutcomes as readonly string[]).includes(value);
}

/** The query's filters: the From day from its start, the To day to its end. */
function filtersOf(fields: FilterFields): AuditLogFilters {
  const [kind, value] = fields.event.split(/:(.*)/s);
  const type =
    kind === "type" ? auditEventTypes.find((candidate) => candidate === value) : undefined;
  const area =
    kind === "area" ? auditEventAreas.find((candidate) => candidate === value) : undefined;
  const from = startOfDay(fields.from);
  const to = startOfDay(fields.to, 1);
  return {
    ...(type === undefined ? {} : { type }),
    ...(area === undefined ? {} : { area }),
    ...(fields.memberId === "" ? {} : { memberId: fields.memberId }),
    ...(isOutcome(fields.outcome) ? { outcome: fields.outcome } : {}),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
}

function AuditEvents({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const members = useMembers();
  const [fields, setFields] = useState<FilterFields>(noFilters);
  const toBeforeFrom = DAY.test(fields.from) && DAY.test(fields.to) && fields.to < fields.from;
  // While the days are the wrong way round, the list keeps the last filters that made sense.
  const [applied, setApplied] = useState<AuditLogFilters>({});
  const log = useAuditLog(applied);

  function change(update: Partial<FilterFields>) {
    const next = { ...fields, ...update };
    setFields(next);
    if (!(DAY.test(next.from) && DAY.test(next.to) && next.to < next.from)) {
      setApplied(filtersOf(next));
    }
  }

  const memberList = members.data?.members ?? [];
  function nameOf(memberId: string): string | undefined {
    const member = memberList.find((candidate) => candidate.id === memberId);
    return member === undefined ? undefined : memberName(member, t);
  }
  function moduleName(key: string): string {
    const surface = surfaces.find((candidate) => candidate.key === key);
    return surface === undefined ? key : t(surface.navLabelKey);
  }

  const eventOptions: SelectOption[] = [
    { value: "", label: t("settings.auditLog.filters.anyEvent") },
  ];
  for (const area of auditEventAreas) {
    const types = auditEventTypes.filter((type) => isInAuditArea(type, area));
    // An area of one event is the event itself.
    if (types.length > 1) {
      eventOptions.push({
        value: `area:${area}`,
        label: t(`audit.areas.${area}`, { ns: "accounts" }),
      });
    }
    for (const type of types) {
      eventOptions.push({
        value: `type:${type}`,
        label: t(`audit.events.${type}`, { ns: "accounts" }),
      });
    }
  }

  const filtered = Object.keys(applied).length > 0;

  return (
    <Section title={t("settings.auditLog.events")}>
      {/* One list card: the filters on top, the events under them as its rows. */}
      <Card padding="none">
        <form
          aria-label={t("settings.auditLog.filters.label")}
          onSubmit={(event) => {
            event.preventDefault();
          }}
          className="grid min-w-0 grid-cols-1 gap-4 p-4 sm:grid-cols-2 md:p-5 lg:grid-cols-3"
        >
          <Select
            label={t("settings.auditLog.filters.event")}
            value={fields.event}
            options={eventOptions}
            onChange={(event) => {
              change({ event });
            }}
          />
          <Select
            label={t("settings.auditLog.filters.member")}
            hint={t("settings.auditLog.filters.memberHint")}
            value={fields.memberId}
            options={[
              { value: "", label: t("settings.auditLog.filters.anyMember") },
              ...memberList.map((member) => ({ value: member.id, label: memberName(member, t) })),
            ]}
            onChange={(memberId) => {
              change({ memberId });
            }}
          />
          <Select
            label={t("settings.auditLog.filters.outcome")}
            value={fields.outcome}
            options={[
              { value: "", label: t("settings.auditLog.filters.anyOutcome") },
              ...auditOutcomes.map((outcome) => ({
                value: outcome,
                label: t(`audit.outcomes.${outcome}`, { ns: "accounts" }),
              })),
            ]}
            onChange={(outcome) => {
              change({ outcome });
            }}
          />
          <Input
            type="date"
            label={t("settings.auditLog.filters.from")}
            value={fields.from}
            onChange={(event) => {
              change({ from: event.target.value });
            }}
          />
          <Input
            type="date"
            label={t("settings.auditLog.filters.to")}
            value={fields.to}
            onChange={(event) => {
              change({ to: event.target.value });
            }}
            error={toBeforeFrom ? t("settings.auditLog.filters.toBeforeFrom") : undefined}
          />
          {Object.values(fields).every((value) => value === "") ? null : (
            <div className="flex items-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setFields(noFilters);
                  setApplied({});
                }}
              >
                {t("settings.auditLog.filters.clear")}
              </Button>
            </div>
          )}
        </form>
        <div className="min-w-0 border-t border-solid border-border">
          <AuditEntriesList
            query={log}
            emptyTitle={t(filtered ? "settings.auditLog.emptyFiltered" : "settings.auditLog.empty")}
            loadFailed={t("settings.auditLog.loadFailed")}
            memberName={nameOf}
            moduleName={moduleName}
          />
        </div>
      </Card>
    </Section>
  );
}

const retentionBounds = { min: AUDIT_RETENTION_DAYS_MIN, max: AUDIT_RETENTION_DAYS_MAX };

/** How long entries are kept, sent with the sign-in limits as they are. */
function Retention({ settings }: { readonly settings: SecuritySettings }) {
  const { t } = useTranslation();
  const toast = useToast();
  const changeSettings = useChangeSecuritySettings();
  const [days, setDays] = useState(() => String(settings.auditRetentionDays));
  const [checked, setChecked] = useState(false);
  const check = checkWholeNumber(days, retentionBounds.min, retentionBounds.max);

  function submit() {
    setChecked(true);
    if (!("value" in check)) return;
    changeSettings.mutate(
      {
        auditRetentionDays: check.value,
        signInFailuresPerMinute: settings.signInFailuresPerMinute,
        signInFailuresPerHour: settings.signInFailuresPerHour,
      },
      {
        onSuccess: (saved) => {
          setDays(String(saved.auditRetentionDays));
          setChecked(false);
          toast.show({ tone: "success", title: t("settings.auditLog.retention.saved") });
        },
      },
    );
  }

  const saveError = securitySaveError(changeSettings.error, t);

  return (
    <SettingsFormSection
      title={t("settings.auditLog.retention.title")}
      description={t("settings.auditLog.retention.description")}
      saving={changeSettings.isPending}
      error={saveError}
      onSubmit={submit}
    >
      <Field
        label={t("settings.auditLog.retention.label")}
        hint={t("settings.auditLog.retention.hint", retentionBounds)}
        error={
          checked && "problem" in check
            ? t(`settings.auditLog.retention.${check.problem}`, retentionBounds)
            : undefined
        }
      >
        <Input
          className="w-field-xs max-w-full"
          inputMode="numeric"
          autoComplete="off"
          value={days}
          onChange={(event) => {
            setDays(event.target.value);
            changeSettings.reset();
          }}
          suffix={
            <span className="type-body-sm text-subtle-foreground">
              {t("settings.auditLog.retention.unit")}
            </span>
          }
        />
      </Field>
    </SettingsFormSection>
  );
}
