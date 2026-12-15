import type { MadeCalendarFeedLink } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  ButtonLink,
  Dialog,
  Drawer,
  Icon,
  breakpointQueries,
  cn,
  useMediaQuery,
} from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/** How long Copy shows "Copied" with its tick, in ms. */
const COPIED_FOR = 2000;

type CopyState = "idle" | "copied" | "failed";

/**
 * The link just made, shown this once: a Dialog from 768px, a bottom sheet on phones. Neither has
 * a close button, and neither a click outside, Escape nor a drag closes it (without `onClose` the
 * design-system Dialog and Drawer can't be dismissed): only Done does, so the link isn't lost by
 * accident.
 */
export function MadeLinkDialog({
  made,
  onDone,
}: {
  readonly made: MadeCalendarFeedLink;
  readonly onDone: () => void;
}) {
  const { t } = useTranslation("calendar");
  const wide = useMediaQuery(breakpointQueries.md);
  const done = (
    <Button variant="secondary" fullWidth={!wide} onClick={onDone}>
      {t("feed.done")}
    </Button>
  );
  const body = <MadeLinkBody made={made} wide={wide} />;
  return wide ? (
    <Dialog title={t("feed.madeTitle")} width={560} actions={done}>
      {body}
    </Dialog>
  ) : (
    <Drawer title={t("feed.madeTitle")} placement="bottom" footer={done}>
      {body}
    </Drawer>
  );
}

function MadeLinkBody({
  made,
  wide,
}: {
  readonly made: MadeCalendarFeedLink;
  readonly wide: boolean;
}) {
  const { t } = useTranslation("calendar");
  const id = useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const box = useRef<HTMLDivElement>(null);
  const [copy, setCopy] = useState<CopyState>("idle");

  useEffect(() => {
    if (copy !== "copied") return undefined;
    const timer = setTimeout(() => {
      setCopy("idle");
    }, COPIED_FOR);
    return () => {
      clearTimeout(timer);
    };
  }, [copy]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(made.url);
      setCopy("copied");
    } catch {
      setCopy("failed");
      // Selected, a long-press or Ctrl+C copies it by hand.
      if (box.current !== null) window.getSelection()?.selectAllChildren(box.current);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-1">
      <Alert tone="warning" title={t("feed.shownOnceTitle")}>
        {t("feed.shownOnce")}
      </Alert>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span id={labelId} className="type-label text-foreground">
          {t("feed.address")}
        </span>
        {/* Focusable, so a keyboard can reach and select it; wraps anywhere, as a link has no spaces. */}
        <div
          ref={box}
          role="textbox"
          aria-readonly="true"
          aria-labelledby={labelId}
          aria-describedby={copy === "failed" ? errorId : undefined}
          tabIndex={0}
          className="min-h-control-md rounded-md border border-solid border-input bg-muted px-3 py-2.5 type-mono wrap-anywhere text-foreground outline-none select-all focus:border-ring focus:shadow-halo"
        >
          {made.url}
        </div>
        {copy === "failed" ? (
          <p
            id={errorId}
            className="m-0 flex items-start gap-1.5 type-body-sm text-destructive-text"
          >
            <Icon name="circle-alert" size={16} className="mt-px" />
            {t("feed.copyFailed")}
          </p>
        ) : null}
      </div>
      {/* On a phone Copy and "Add to calendar" share the row half and half. */}
      <div className={cn("gap-2", wide ? "flex flex-wrap" : "grid grid-cols-2")}>
        <Button
          iconLeft={<Icon name={copy === "copied" ? "check" : "copy"} size={14} />}
          className={cn(
            copy === "copied" &&
              "bg-success-subtle text-success-foreground enabled:hover:bg-success-subtle enabled:active:bg-success-subtle",
          )}
          onClick={() => void copyLink()}
        >
          {copy === "copied" ? t("feed.copied") : t("feed.copy")}
        </Button>
        <ButtonLink
          variant="secondary"
          href={made.webcalUrl}
          iconLeft={<Icon name="calendar" size={14} />}
        >
          {t("feed.addToCalendar")}
        </ButtonLink>
      </div>
      {/* Says the copy worked to a screen reader, politely; the button's new name alone isn't announced. */}
      <span role="status" className="sr-only">
        {copy === "copied" ? t("feed.copied") : ""}
      </span>
      <hr className="m-0 h-px border-0 bg-border" />
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="m-0 type-card-title text-foreground">{t("feed.steps.title")}</h3>
        <div className={cn("grid gap-3", wide && "grid-cols-2")}>
          <Step name={t("feed.steps.iphoneName")} text={t("feed.steps.iphone")} />
          <Step name={t("feed.steps.androidName")} text={t("feed.steps.android")} />
        </div>
      </div>
    </div>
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
