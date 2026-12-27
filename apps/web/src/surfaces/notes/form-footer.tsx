import { Button } from "@nothomealone/design-system";
import { PageFooter } from "../../shell/page-footer.tsx";

export interface FormFooterProps {
  /** What isn't saved, on the left from 768px: "Not saved yet". */
  readonly status?: string | undefined;
  /** Cancel or Discard, left of the primary. */
  readonly secondaryLabel: string;
  readonly onSecondary: () => void;
  /** The primary's name, saying what it saves: "Save the note". */
  readonly primaryLabel: string;
  /** The id of the form the primary submits, since the footer is outside it. */
  readonly form: string;
  /** While saving: the primary shows a spinner. */
  readonly saving: boolean;
  /**
   * Under 768px the footer takes the bottom bar's place, the route hiding it
   * (`ownFooterOnPhone`), as a new note does; otherwise it sits above the bar.
   */
  readonly replacesBottomBar: boolean;
}

/**
 * A full-page form's actions, stuck to the foot of the page while it scrolls (spec.md › Forms):
 * what isn't saved on the left, then the secondary action and the primary. Under 768px only the
 * two buttons, the primary the wider. Put it after the page's PageLayout.
 */
export function FormFooter({
  status,
  secondaryLabel,
  onSecondary,
  primaryLabel,
  form,
  saving,
  replacesBottomBar,
}: FormFooterProps) {
  return (
    <PageFooter replacesBottomBar={replacesBottomBar}>
      {/* Under 768px the primary takes three fifths of the width, Cancel the rest. The page's
          width, so the buttons line up with its column. */}
      <div className="mx-auto grid max-w-content grid-cols-5 gap-2 py-3 md:flex md:items-center">
        {status === undefined ? null : (
          <span className="hidden min-w-0 flex-1 items-center gap-2 type-body-sm text-muted-foreground md:flex">
            <span aria-hidden="true" className="size-2 flex-none rounded-full bg-warning" />
            {status}
          </span>
        )}
        <Button variant="secondary" onClick={onSecondary} className="col-span-2 md:ml-auto">
          {secondaryLabel}
        </Button>
        <Button type="submit" form={form} loading={saving} className="col-span-3">
          {primaryLabel}
        </Button>
      </div>
    </PageFooter>
  );
}
