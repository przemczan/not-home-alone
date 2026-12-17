import {
  problemTypes,
  TIME_OF_DAY_PATTERN,
  type NotificationEmailAvailability,
  type NotificationSettings,
  type NotificationTypeSetting,
  type QuietHours,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  ErrorState,
  Field,
  FieldRow,
  Input,
  LoadingState,
  Section,
  Switch,
  cn,
  useToast,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useId, useState, type ComponentType, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useNotificationSettings,
  useSetNotificationTypeSetting,
  useSetQuietHours,
} from "../../api/notification-settings.ts";
import { ApiProblem } from "../../api/client.ts";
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
  if (!settings.isSuccess) {
    // Both Sections wait in one card's place, so the page doesn't jump when they come.
    return (
      <Card>
        {settings.isError ? (
          <ErrorState
            title={t("settings.loadFailed")}
            retryLabel={t("page.tryAgain")}
            retrying={settings.isFetching}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        ) : (
          <LoadingState label={t("settings.loading")} rows={3} slowMessage={t("page.slow")} />
        )}
      </Card>
    );
  }
  return (
    <>
      <QuietHoursSection settings={settings.data} />
      <TypesSection
        types={settings.data.types}
        emailAvailability={settings.data.emailAvailability}
        surfaces={surfaces}
      />
    </>
  );
}

/** A time zone as people read it: `America/New York`, not `America/New_York`. */
function zoneLabel(zone: string): string {
  return zone.replaceAll("_", " ");
}

/** Quiet hours: a switch that saves at once, and when on, From and To saved by the card's foot. */
function QuietHoursSection({ settings }: { readonly settings: NotificationSettings }) {
  const { t } = useTranslation("notifications");
  const toast = useToast();
  const formId = useId();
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

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setQuietHours.isPending) return;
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
    <Section title={t("settings.quietHours.title")}>
      <Card
        padding="none"
        footer={
          quietHours.enabled ? (
            <div className="flex justify-end">
              <Button type="submit" form={formId} loading={setQuietHours.isPending}>
                {t("settings.quietHours.save")}
              </Button>
            </div>
          ) : undefined
        }
      >
        <SwitchRow
          label={t("settings.quietHours.label")}
          description={t(
            quietHours.enabled ? "settings.quietHours.on" : "settings.quietHours.off",
            { from: quietHours.from, to: quietHours.to },
          )}
          checked={quietHours.enabled}
          disabled={setQuietHours.isPending}
          onChange={switchQuietHours}
          className="rounded-t-lg"
        />
        <div className="flex min-w-0 flex-col gap-4 border-t border-solid border-border px-4 py-4 md:px-5">
          {quietHours.enabled ? (
            <form id={formId} onSubmit={submit} noValidate>
              <fieldset
                disabled={setQuietHours.isPending}
                className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
              >
                {/* From and To side by side, on a phone too. */}
                <FieldRow>
                  <Field label={t("settings.quietHours.from")} width="sm" error={invalidError}>
                    <Input
                      type="time"
                      value={from}
                      onChange={(event) => {
                        setFrom(event.target.value);
                      }}
                    />
                  </Field>
                  <Field
                    label={t("settings.quietHours.to")}
                    width="sm"
                    error={sameTimesError ?? invalidError}
                  >
                    <Input
                      type="time"
                      value={to}
                      onChange={(event) => {
                        setTo(event.target.value);
                      }}
                    />
                  </Field>
                </FieldRow>
              </fieldset>
            </form>
          ) : sameTimesError === undefined ? null : (
            <Alert tone="danger">{sameTimesError}</Alert>
          )}
          <p className="m-0 type-caption text-subtle-foreground">
            {t("settings.quietHours.timeZone", { zone: zoneLabel(settings.timeZone) })}{" "}
            <Link
              to="/account/profile"
              className="relative cursor-pointer text-indicator underline hit-area hover:text-foreground"
            >
              {t("settings.quietHours.changeTimeZone")}
            </Link>
          </p>
          {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
        </div>
      </Card>
    </Section>
  );
}

interface SwitchRowProps {
  readonly label: string;
  readonly description: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (checked: boolean) => void;
  /** Rounds the corners the row shares with its card, so its hover fill keeps them. */
  readonly className?: string;
}

/**
 * A setting that applies the moment it's switched: the whole row is the switch's label, so a tap
 * anywhere on it switches, with a hover fill and the pointer while it can be switched.
 */
export function SwitchRow({
  label,
  description,
  checked,
  disabled,
  onChange,
  className,
}: SwitchRowProps) {
  return (
    <Switch
      label={<span className="break-words">{label}</span>}
      description={description}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      className={cn(
        "min-h-row min-w-0 px-4 py-3 hover:not-has-disabled:bg-accent md:px-5",
        className,
      )}
    />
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

/** Why email can't be switched on, in words; the profile link follows when a confirmation helps. */
function emailUnavailableText(
  reason: Exclude<NotificationEmailAvailability, "available">,
  t: TFunction<"notifications">,
): string {
  return reason === "email-not-set"
    ? t("settings.types.emailNotSet")
    : t("settings.types.emailNoConfirmed");
}

/** In-app, push and email for each type, a card per module, the columns named once at its top. */
function TypesSection({
  types,
  emailAvailability,
  surfaces,
}: {
  readonly types: readonly NotificationTypeSetting[];
  readonly emailAvailability: NotificationEmailAvailability;
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation("notifications");
  const setType = useSetNotificationTypeSetting();
  const groups = groupTypes(types, surfaces, t);
  const emailUnavailable = emailAvailability !== "available";
  let error: string | undefined;
  if (setType.error !== null) {
    const problemType = problemTypeOf(setType.error);
    if (problemType === problemTypes.notificationTypeNotFound) {
      error = t("settings.types.notFound");
    } else if (problemType === problemTypes.notificationEmailUnavailable) {
      const reasons = setType.error instanceof ApiProblem ? setType.error.problem.reasons : [];
      error = emailUnavailableText(
        reasons?.includes("email-not-set") === true ? "email-not-set" : "no-confirmed-email",
        t,
      );
    } else {
      error = t(commonErrorKey(setType.error), { ns: "common" });
    }
  }

  function change(
    type: NotificationTypeSetting,
    next: Pick<NotificationTypeSetting, "inApp" | "push" | "email">,
  ) {
    setType.reset();
    setType.mutate({ type: type.type, ...next });
  }

  return (
    <Section title={t("settings.types.title")} description={t("settings.types.intro")}>
      {emailUnavailable ? (
        <Alert tone="info">
          {emailUnavailableText(emailAvailability, t)}
          {emailAvailability === "no-confirmed-email" ? (
            <>
              {" "}
              <Link
                to="/account/profile"
                className="relative cursor-pointer text-indicator underline hit-area hover:text-foreground"
              >
                {t("settings.types.emailConfirmLink")}
              </Link>
            </>
          ) : null}
        </Alert>
      ) : null}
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
          {/* The column names, once per card, so a row stays one line on a phone. */}
          <div aria-hidden="true" className="flex min-w-0 items-end px-4 pt-3 pb-1 md:px-5">
            <span className="min-w-0 flex-1" />
            <span className="w-13 flex-none text-center md:w-22 type-caption text-subtle-foreground">
              {t("settings.types.inApp")}
            </span>
            <span className="w-13 flex-none text-center md:w-22 type-caption text-subtle-foreground">
              {t("settings.types.push")}
            </span>
            <span className="w-13 flex-none text-center md:w-22 type-caption text-subtle-foreground">
              {t("settings.types.email")}
            </span>
          </div>
          <ul aria-label={group.title} className="m-0 flex list-none flex-col p-0">
            {group.types.map((type) => (
              <TypeRow
                key={type.type}
                type={type}
                disabled={setType.isPending}
                emailDisabled={emailUnavailable}
                onChange={(next) => {
                  change(type, next);
                }}
              />
            ))}
          </ul>
        </Card>
      ))}
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </Section>
  );
}

/** One type: its name, and its three switches, grouped under the name for a screen reader. */
function TypeRow({
  type,
  disabled,
  emailDisabled,
  onChange,
}: {
  readonly type: NotificationTypeSetting;
  readonly disabled: boolean;
  /** Email can't be switched on for this member now, so its switches are off limits. */
  readonly emailDisabled: boolean;
  readonly onChange: (next: Pick<NotificationTypeSetting, "inApp" | "push" | "email">) => void;
}) {
  const { t } = useTranslation("notifications");
  const nameId = useId();
  // Each switch's cell is its 44px target, with the row's hover fill.
  const cell = "w-13 flex-none md:w-22 justify-center rounded-md hover:not-has-disabled:bg-accent";
  return (
    <li className="border-t border-solid border-border first:border-t-0">
      <div
        role="group"
        aria-labelledby={nameId}
        className="flex min-h-row min-w-0 items-center px-4 py-1 md:px-5"
      >
        <span id={nameId} className="min-w-0 flex-1 type-body break-words text-foreground">
          {t(type.labelKey, { ns: type.namespace })}
        </span>
        <Switch
          aria-label={t("settings.types.inApp")}
          checked={type.inApp}
          disabled={disabled}
          onChange={(inApp) => {
            onChange({ inApp, push: type.push, email: type.email });
          }}
          className={cell}
        />
        <Switch
          aria-label={t("settings.types.push")}
          checked={type.push}
          disabled={disabled}
          onChange={(push) => {
            onChange({ inApp: type.inApp, push, email: type.email });
          }}
          className={cell}
        />
        {type.emailOffered ? (
          <Switch
            aria-label={t("settings.types.email")}
            checked={type.email}
            disabled={disabled || emailDisabled}
            onChange={(email) => {
              onChange({ inApp: type.inApp, push: type.push, email });
            }}
            className={cell}
          />
        ) : (
          <span className="flex w-13 flex-none justify-center md:w-22">
            <span className="sr-only">{t("settings.types.emailNotOffered")}</span>
          </span>
        )}
      </div>
    </li>
  );
}
