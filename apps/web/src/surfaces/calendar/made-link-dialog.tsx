import type { MadeCalendarFeedLink } from "@nothomealone/contracts";
import {
  Alert,
  ButtonLink,
  Icon,
  breakpointQueries,
  cn,
  useMediaQuery,
} from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { ShownOnceDialog, ShownOnceLink } from "../../shell/shown-once-link.tsx";

/** The link just made, shown this once: only Done closes it (ShownOnceDialog). */
export function MadeLinkDialog({
  made,
  onDone,
}: {
  readonly made: MadeCalendarFeedLink;
  readonly onDone: () => void;
}) {
  const { t } = useTranslation("calendar");
  const wide = useMediaQuery(breakpointQueries.md);
  return (
    <ShownOnceDialog title={t("feed.madeTitle")} doneLabel={t("feed.done")} onDone={onDone}>
      <div className="flex min-w-0 flex-col gap-4 pb-1">
        <Alert tone="warning" title={t("feed.shownOnceTitle")}>
          {t("feed.shownOnce")}
        </Alert>
        <ShownOnceLink
          url={made.url}
          messages={{
            label: t("feed.address"),
            copy: t("feed.copy"),
            copied: t("feed.copied"),
            copyFailed: t("feed.copyFailed"),
          }}
          actions={
            <ButtonLink
              variant="secondary"
              href={made.webcalUrl}
              iconLeft={<Icon name="calendar" size={14} />}
            >
              {t("feed.addToCalendar")}
            </ButtonLink>
          }
        />
        <hr className="m-0 h-px border-0 bg-border" />
        <div className="flex min-w-0 flex-col gap-3">
          <h3 className="m-0 type-card-title text-foreground">{t("feed.steps.title")}</h3>
          <div className={cn("grid gap-3", wide && "grid-cols-2")}>
            <Step name={t("feed.steps.iphoneName")} text={t("feed.steps.iphone")} />
            <Step name={t("feed.steps.androidName")} text={t("feed.steps.android")} />
          </div>
        </div>
      </div>
    </ShownOnceDialog>
  );
}

function Step({ name, text }: { readonly name: string; readonly text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-md bg-muted px-3.5 py-3">
      <h4 className="m-0 type-label text-foreground">{name}</h4>
      <p className="m-0 type-body-sm text-muted-foreground">{text}</p>
    </div>
  );
}
