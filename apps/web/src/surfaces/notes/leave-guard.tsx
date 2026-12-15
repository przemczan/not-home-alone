import { Button, Dialog } from "@nothomealone/design-system";
import { useBlocker } from "@tanstack/react-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

export interface LeaveGuard {
  /** True while a way out waits for the member's answer. */
  readonly asking: boolean;
  /** Stays on the page: the way out is dropped. */
  readonly stay: () => void;
  /** Goes the way out the member took, discarding what isn't saved. */
  readonly leave: () => void;
}

// One function for every render, so the router keeps the one blocker rather than replacing it.
const blockAll = () => true;

/**
 * Holds every way out of a page while `unsaved` (a link, Back, a navigation of the page's own such
 * as Cancel) until the member answers, and has the browser ask before a reload or closing the tab,
 * a prompt of its own that can't be styled. A navigation after saving passes `ignoreBlocker`.
 */
export function useLeaveGuard(unsaved: boolean): LeaveGuard {
  const blocker = useBlocker({
    shouldBlockFn: blockAll,
    enableBeforeUnload: unsaved,
    disabled: !unsaved,
    withResolver: true,
  });
  return {
    asking: blocker.status === "blocked",
    stay: () => {
      blocker.reset?.();
    },
    leave: () => {
      blocker.proceed?.();
    },
  };
}

/** What is left: a draft never saved, or the changes to a saved note. */
export type LeaveSubject = "checklistDraft" | "noteDraft" | "changes";

const texts = {
  checklistDraft: { title: "leave.title", body: "leave.checklistBody", discard: "leave.discard" },
  noteDraft: { title: "leave.title", body: "leave.noteBody", discard: "leave.discard" },
  changes: {
    title: "leave.changesTitle",
    body: "leave.changesBody",
    discard: "leave.discardChanges",
  },
} as const satisfies Record<LeaveSubject, Record<string, string>>;

/** Asks before leaving what isn't saved, the focus on "Keep editing". */
export function LeaveDialog({
  guard,
  subject,
}: {
  readonly guard: LeaveGuard;
  readonly subject: LeaveSubject;
}) {
  const { t } = useTranslation("notes");
  const stay = useRef<HTMLButtonElement>(null);
  const shown = texts[subject];
  return (
    <Dialog
      open={guard.asking}
      tone="danger"
      title={t(shown.title)}
      description={t(shown.body)}
      closeLabel={t("leave.close")}
      initialFocus={stay}
      onClose={guard.stay}
      actions={
        <>
          <Button ref={stay} variant="secondary" onClick={guard.stay}>
            {t("leave.stay")}
          </Button>
          <Button variant="danger" onClick={guard.leave}>
            {t(shown.discard)}
          </Button>
        </>
      }
    />
  );
}
