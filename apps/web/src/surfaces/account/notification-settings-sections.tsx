import {
  problemTypes,
  TIME_OF_DAY_PATTERN,
  type NotificationSettings,
  type NotificationTypeSetting,
  type QuietHours,
} from "@nothomealone/contracts";
import { Alert, Button, Card, Input, Switch, useToast } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useId, useState, type ComponentType, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useNotificationSettings,
  useSetNotificationTypeSetting,
  useSetQuietHours,
} from "../../api/notification-settings.ts";
import { SectionGroup } from "../../shell/action-section.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import type { WebSurface } from "../../shell/surfaces.ts";

/**
 * The member's own notification settings (docs/notifications/spec.md#settings-and-quiet-hours):
 * quiet hours, then in-app and push for each type, each switch saving at once. They belong to the
 * member, not the device, so push can be chosen here on a device without push too.
 */
export function NotificationSettingsSections({
  surfaces,
}: {
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation("notifications");
  const settings = useNotificationSettings();
  if (settings.isError) return <Alert tone="danger">{t("settings.loadFailed")}</Alert>;
  if (!settings.isSuccess) return null;
  return (
    <>
      <QuietHoursSection settings={settings.data} />
      <TypesSection types={settings.data.types} surfaces={surfaces} />
    </>
  );
}

/** A time zone as people read it: `America/New York`, not `America/New_York`. */
function zoneLabel(zone: string): string {
  return zone.replaceAll("_", " ");
}

/** Quiet hours: a switch that saves at once, and when on, From and To saved together. */
function QuietHoursSection({ settings }: { readonly settings: NotificationSettings }) {
  const { t } = useTranslation("notifications");
  const toast = useToast();
  const setQuietHours = useSetQuietHours();
  const { quietHours } = settings;
  const [from, setFrom] = useState(quietHours.from);
  const [to, setTo] = useState(quietHours.to);
  const [checked, setChecked] = useState(false);

  const sameTimes = from === to;
  const timesValid = TIME_OF_DAY_PATTERN.test(from) && TIME_OF_DAY_PATTERN.test(to);

  function save(next: QuietHours, onSaved?: () => void) {
    setQuietHours.mutate(next, {
      onSuccess: (saved) => {
        // The server's times, which it offers again while quiet hours are off.
        setFrom(saved.quietHours.from);
        setTo(saved.quietHours.to);
        setChecked(false);
        onSaved?.();
      },
    });
  }

  function switchQuietHours(enabled: boolean) {
    setQuietHours.reset();
    if (enabled && (sameTimes || !timesValid)) {
      setChecked(true);
      return;
    }
    save({ enabled, from, to });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    setQuietHours.reset();
    if (sameTimes || !timesValid) return;
    save({ enabled: true, from, to }, () => {
      toast.show({ tone: "success", title: t("settings.quietHours.saved") });
    });
  }

  const errorType = problemTypeOf(setQuietHours.error);
  const sameTimesError =
    (checked && sameTimes) || errorType === problemTypes.validationFailed
      ? t("settings.quietHours.sameTimes")
      : undefined;
  const invalidError = checked && !timesValid ? t("settings.quietHours.invalidTime") : undefined;
  const saveError =
    setQuietHours.error === null || errorType === problemTypes.validationFailed
      ? undefined
      : t(commonErrorKey(setQuietHours.error), { ns: "common" });

  return (
    <SectionGroup
      title={t("settings.quietHours.title")}
      after={saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
    >
      <div className="flex min-h-row min-w-0 items-center border-b border-solid border-border px-4 py-1 last:border-b-0">
        <Switch
          label={<span className="break-words">{t("settings.quietHours.label")}</span>}
          description={t(
            quietHours.enabled ? "settings.quietHours.on" : "settings.quietHours.off",
            { from: quietHours.from, to: quietHours.to },
          )}
          checked={quietHours.enabled}
          disabled={setQuietHours.isPending}
          onChange={switchQuietHours}
          className="min-w-0"
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4 px-4 py-4">
        {quietHours.enabled ? (
          <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                type="time"
                label={t("settings.quietHours.from")}
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                }}
                error={invalidError}
              />
              <Input
                type="time"
                label={t("settings.quietHours.to")}
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                }}
                error={sameTimesError ?? invalidError}
              />
            </div>
            <div>
              <Button type="submit" loading={setQuietHours.isPending}>
                {t("settings.quietHours.save")}
              </Button>
            </div>
          </form>
        ) : sameTimesError === undefined ? null : (
          <Alert tone="danger">{sameTimesError}</Alert>
        )}
        <p className="m-0 type-caption text-subtle-foreground">
          {t("settings.quietHours.timeZone", { zone: zoneLabel(settings.timeZone) })}{" "}
          <Link
            to="/account/profile"
            className="text-indicator underline hover:text-foreground focus-visible:shadow-focus"
          >
            {t("settings.quietHours.changeTimeZone")}
          </Link>
        </p>
      </div>
    </SectionGroup>
  );
}

/** The types of one module, or the platform's, under the card's title. */
interface TypeGroup {
  readonly key: string;
  readonly title: string;
  readonly types: readonly NotificationTypeSetting[];
  /** The module's own notification settings, shown above its types. */
  readonly settings?: ComponentType | undefined;
}

/** The types by module, in the order the server gives them, the platform's (admin alerts) last. */
function groupTypes(
  types: readonly NotificationTypeSetting[],
  surfaces: readonly WebSurface[],
  t: TFunction<"notifications">,
): TypeGroup[] {
  const byModule = new Map<string | null, NotificationTypeSetting[]>();
  for (const type of types) {
    const group = byModule.get(type.moduleKey);
    if (group === undefined) byModule.set(type.moduleKey, [type]);
    else group.push(type);
  }
  const groups: TypeGroup[] = [];
  for (const [moduleKey, moduleTypes] of byModule) {
    if (moduleKey === null) continue;
    const surface = surfaces.find((candidate) => candidate.key === moduleKey);
    groups.push({
      key: moduleKey,
      title: surface === undefined ? moduleKey : t(surface.navLabelKey),
      types: moduleTypes,
      settings: surface?.notificationSettings,
    });
  }
  const platform = byModule.get(null);
  if (platform !== undefined) {
    groups.push({ key: "", title: t("settings.types.adminAlerts"), types: platform });
  }
  return groups;
}

/** In-app and push for each type, a card per module. */
function TypesSection({
  types,
  surfaces,
}: {
  readonly types: readonly NotificationTypeSetting[];
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation("notifications");
  const headingId = useId();
  const setType = useSetNotificationTypeSetting();
  const groups = groupTypes(types, surfaces, t);
  const error =
    setType.error === null
      ? undefined
      : problemTypeOf(setType.error) === problemTypes.notificationTypeNotFound
        ? t("settings.types.notFound")
        : t(commonErrorKey(setType.error), { ns: "common" });

  function change(
    type: NotificationTypeSetting,
    next: Pick<NotificationTypeSetting, "inApp" | "push">,
  ) {
    setType.reset();
    setType.mutate({ type: type.type, ...next });
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {t("settings.types.title")}
        </h2>
        <p className="m-0 type-body text-muted-foreground">{t("settings.types.intro")}</p>
      </div>
      {groups.length === 0 ? (
        <p className="m-0 type-body text-muted-foreground">{t("settings.types.empty")}</p>
      ) : null}
      {groups.map((group) => (
        <Card key={group.key} title={group.title} padding="none">
          {group.settings === undefined ? null : (
            <div className="min-w-0 border-b border-solid border-border">
              <group.settings />
            </div>
          )}
          <ul aria-label={group.title} className="m-0 flex list-none flex-col p-0">
            {group.types.map((type) => (
              <TypeRow
                key={type.type}
                type={type}
                disabled={setType.isPending}
                onChange={(next) => {
                  change(type, next);
                }}
              />
            ))}
          </ul>
        </Card>
      ))}
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </section>
  );
}

/** One type: its name, and its two switches, grouped under the name for a screen reader. */
function TypeRow({
  type,
  disabled,
  onChange,
}: {
  readonly type: NotificationTypeSetting;
  readonly disabled: boolean;
  readonly onChange: (next: Pick<NotificationTypeSetting, "inApp" | "push">) => void;
}) {
  const { t } = useTranslation("notifications");
  const nameId = useId();
  return (
    <li className="flex min-w-0 flex-col gap-1 border-b border-solid border-border px-4 py-3 last:border-b-0">
      <span id={nameId} className="type-body font-semibold break-words text-foreground">
        {t(type.labelKey, { ns: type.namespace })}
      </span>
      <div
        role="group"
        aria-labelledby={nameId}
        className="grid min-w-0 grid-cols-1 gap-x-6 sm:grid-cols-2"
      >
        <Switch
          label={t("settings.types.inApp")}
          checked={type.inApp}
          disabled={disabled}
          onChange={(inApp) => {
            onChange({ inApp, push: type.push });
          }}
          className="min-w-0"
        />
        <Switch
          label={t("settings.types.push")}
          checked={type.push}
          disabled={disabled}
          onChange={(push) => {
            onChange({ inApp: type.inApp, push });
          }}
          className="min-w-0"
        />
      </div>
    </li>
  );
}
