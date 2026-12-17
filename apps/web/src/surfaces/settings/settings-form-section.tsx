import { Alert, Button, Card, Section } from "@nothomealone/design-system";
import { useId, type ReactNode, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";

interface SettingsFormSectionProps {
  readonly title: string;
  /** A sentence under the title: what the group's settings do. */
  readonly description?: string | undefined;
  /** True while the group saves: Save shows a spinner and the fields are read-only. */
  readonly saving: boolean;
  /** The server's error, shown in the card above its footer. */
  readonly error?: string | undefined;
  /** A note on the left of the footer, such as the free space now. */
  readonly footnote?: ReactNode;
  readonly onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  /** The group's fields, 16px apart. */
  readonly children: ReactNode;
}

/**
 * One group of a Settings tab that saves on its own (spec.md › Forms): a Section holding a Card
 * with the fields, the server's error under them, and "Save changes" in the card's footer. A save
 * that works shows a toast, which the caller raises, so the card keeps only what still needs doing.
 */
export function SettingsFormSection({
  title,
  description,
  saving,
  error,
  footnote,
  onSubmit,
  children,
}: SettingsFormSectionProps) {
  const { t } = useTranslation();
  const formId = useId();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    onSubmit(event);
  }

  return (
    <Section title={title} description={description}>
      <Card
        footer={
          <div className="flex items-center justify-end gap-3">
            {footnote == null ? null : <div className="mr-auto min-w-0">{footnote}</div>}
            <Button type="submit" form={formId} loading={saving}>
              {t("settings.save")}
            </Button>
          </div>
        }
      >
        <form id={formId} noValidate onSubmit={submit}>
          {/* Free text is full width up to form-max (spec.md › Forms), however wide the page. */}
          <fieldset
            disabled={saving}
            className="m-0 flex max-w-form min-w-0 flex-col gap-4 border-0 p-0"
          >
            {children}
            {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
          </fieldset>
        </form>
      </Card>
    </Section>
  );
}
