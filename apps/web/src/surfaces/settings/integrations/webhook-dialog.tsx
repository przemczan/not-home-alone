import {
  WEBHOOK_ADDRESS_MAX_LENGTH,
  WEBHOOK_NAME_MAX_LENGTH,
  webhookEventChoices,
  type Webhook,
  type WebhookEventChoice,
} from "@nothomealone/contracts";
import {
  Alert,
  Checkbox,
  Field,
  FormDialog,
  Icon,
  Input,
  useToast,
} from "@nothomealone/design-system";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeWebhook, useCreateWebhook, type WebhookFields } from "../../../api/webhooks.ts";
import { OfflineAlert } from "../../../shell/connections/connection-parts.tsx";
import { usePlaceNames } from "../../../shell/place-names.ts";
import { useOnline } from "../../../shell/use-online.ts";
import {
  changeOf,
  formOf,
  webhookOf,
  type WebhookForm,
  type WebhookFormProblems,
} from "./webhook-form.ts";
import { useTickedPlaces } from "./use-ticked-places.ts";
import { WebhookSecretDialog } from "./webhook-secret-dialog.tsx";
import { eventGroups, isAboutPlaces, useWebhookErrorWords } from "./webhook-words.ts";

/**
 * Makes a webhook: its name, its address and what it is told about. Its signing secret then takes
 * the form's place until Done, which hands the webhook on.
 */
export function WebhookDialog({
  onClose,
  onMade,
}: {
  readonly onClose: () => void;
  readonly onMade: (webhook: Webhook) => void;
}) {
  const { t } = useTranslation("webhooks");
  const create = useCreateWebhook();
  const [made, setMade] = useState<{ readonly webhook: Webhook; readonly secret: string }>();

  if (made !== undefined) {
    return (
      <WebhookSecretDialog
        secret={made.secret}
        replaced={false}
        onDone={() => {
          onClose();
          onMade(made.webhook);
        }}
      />
    );
  }
  return (
    <WebhookFormDialog
      title={t("new")}
      description={t("form.newBody")}
      saveLabel={t("form.make")}
      saving={create.isPending}
      error={create.error}
      onSave={(fields) => {
        create.mutate(fields, { onSuccess: setMade });
      }}
      onClose={() => {
        // A secret on its way would be lost with the dialog.
        if (!create.isPending) onClose();
      }}
    />
  );
}

/** Changes a webhook's name, address and what it is told about; its secret stays. */
export function EditWebhookDialog({
  webhook,
  onClose,
}: {
  readonly webhook: Webhook;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("webhooks");
  const toast = useToast();
  const change = useChangeWebhook(webhook.id);
  return (
    <WebhookFormDialog
      webhook={webhook}
      title={t("form.editTitle", { name: webhook.name })}
      saveLabel={t("form.save")}
      saving={change.isPending}
      error={change.error}
      onSave={(fields) => {
        change.mutate(changeOf(fields, webhook), {
          onSuccess: ({ name }) => {
            toast.show({ tone: "success", title: t("form.saved", { name }) });
            onClose();
          },
        });
      }}
      onClose={onClose}
    />
  );
}

interface WebhookFormDialogProps {
  readonly webhook?: Webhook;
  readonly title: string;
  readonly description?: string;
  readonly saveLabel: string;
  readonly saving: boolean;
  readonly error: Error | null;
  readonly onSave: (fields: WebhookFields) => void;
  readonly onClose: () => void;
}

function WebhookFormDialog({
  webhook,
  title,
  description,
  saveLabel,
  saving,
  error,
  onSave,
  onClose,
}: WebhookFormDialogProps) {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  const online = useOnline();
  const errorWords = useWebhookErrorWords();
  const nameField = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(() => formOf(webhook));
  const [checked, setChecked] = useState(false);

  const described = webhookOf(form, webhook);
  const problems: WebhookFormProblems =
    checked && described.fields === undefined ? described.problems : {};

  function edit(change: Partial<WebhookForm>) {
    setForm({ ...form, ...change });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      primary={{ label: saveLabel, loading: saving, disabled: !online }}
      cancelLabel={common("settings.integrations.cancel")}
      closeLabel={common("settings.integrations.close")}
      {...(webhook === undefined ? { initialFocus: nameField } : {})}
      error={
        !online ? (
          <OfflineAlert />
        ) : error === null ? null : (
          <Alert tone="danger">{errorWords(error)}</Alert>
        )
      }
      onSubmit={() => {
        setChecked(true);
        if (described.fields !== undefined) onSave(described.fields);
      }}
    >
      <Field
        label={t("form.name")}
        error={problems.name === undefined ? undefined : t(`form.${problems.name}`)}
      >
        <Input
          ref={nameField}
          autoComplete="off"
          maxLength={WEBHOOK_NAME_MAX_LENGTH}
          placeholder={t("form.namePlaceholder")}
          value={form.name}
          onChange={(event) => {
            edit({ name: event.target.value });
          }}
        />
      </Field>
      <Field
        label={t("form.address")}
        error={problems.address === undefined ? undefined : t(`form.${problems.address}`)}
      >
        <Input
          type="url"
          autoComplete="off"
          maxLength={WEBHOOK_ADDRESS_MAX_LENGTH}
          placeholder="https://"
          value={form.address}
          onChange={(event) => {
            edit({ address: event.target.value });
          }}
        />
      </Field>
      <Checkbox
        className="flex w-full rounded-lg border border-solid border-border px-4 py-3"
        label={t("form.inHomeNetwork")}
        description={t("form.inHomeNetworkHint")}
        checked={form.inHomeNetwork}
        onChange={(inHomeNetwork) => {
          edit({ inHomeNetwork });
        }}
      />
      <EventFields
        events={form.events}
        error={problems.events === undefined ? undefined : t(`form.${problems.events}`)}
        onChange={(events) => {
          edit({ events });
        }}
      />
      {form.events.some(isAboutPlaces) ? (
        <Alert tone="warning" title={t("form.placesTitle")}>
          {t("form.placesBody")}
        </Alert>
      ) : null}
    </FormDialog>
  );
}

/** What an event about places tells, and of which places; nothing when they can't be read. */
function PlacesTold() {
  const { t } = useTranslation("webhooks");
  const placeNames = usePlaceNames();
  const ticked = useTickedPlaces();
  if (ticked === undefined) return null;
  return (
    <p className="m-0 type-body-sm text-subtle-foreground wrap-anywhere">
      {ticked.length === 0
        ? t("form.placesNoneTicked")
        : t("form.placesTold", { places: placeNames(ticked) })}
    </p>
  );
}

/** The events a webhook is told about, ticked in groups: two beside each other from 768px. */
function EventFields({
  events,
  error,
  onChange,
}: {
  readonly events: readonly WebhookEventChoice[];
  readonly error: string | undefined;
  readonly onChange: (events: readonly WebhookEventChoice[]) => void;
}) {
  const { t } = useTranslation("webhooks");
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint${error === undefined ? "" : ` ${id}-error`}`}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <span id={`${id}-label`} className="type-label text-foreground">
        {t("form.events")}
      </span>
      <p id={`${id}-hint`} className="m-0 type-body-sm text-subtle-foreground">
        {t("form.eventsHint")}
      </p>
      {error === undefined ? null : (
        <p
          id={`${id}-error`}
          role="alert"
          className="m-0 flex items-start gap-1.5 type-body-sm text-destructive-text"
        >
          <Icon name="circle-alert" size={16} className="mt-px" />
          {error}
        </p>
      )}
      <div className="mt-1 grid min-w-0 grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
        {eventGroups.map((group) => (
          <div
            key={group.key}
            role="group"
            aria-labelledby={`${id}-${group.key}`}
            className="flex min-w-0 flex-col gap-1"
          >
            <span id={`${id}-${group.key}`} className="type-body-sm text-subtle-foreground">
              {t(`groups.${group.key}`)}
            </span>
            {group.events.map((event) => (
              <Checkbox
                key={event}
                className="flex w-full py-1.5"
                label={t(`events.${event}`)}
                checked={events.includes(event)}
                onChange={(ticked) => {
                  onChange(
                    webhookEventChoices.filter((other) =>
                      other === event ? ticked : events.includes(other),
                    ),
                  );
                }}
              />
            ))}
            {group.key === "places" ? <PlacesTold /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
