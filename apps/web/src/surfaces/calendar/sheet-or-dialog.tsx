import {
  breakpointQueries,
  Dialog,
  Drawer,
  FormActions,
  useMediaQuery,
  type FormActionsProps,
} from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A dialog from 768px and a bottom sheet on a phone, as a form opens, for what isn't a form. */
export function SheetOrDialog({
  title,
  description,
  actions,
  width,
  onClose,
  children,
}: {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions: Pick<FormActionsProps, "primary" | "cancel" | "error">;
  /** The dialog's width in px; the design system's own when left out. */
  readonly width?: number;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation("calendar");
  const wide = useMediaQuery(breakpointQueries.md);
  const shared = { title, description, onClose, closeLabel: t("event.close") };
  const footer = <FormActions {...actions} stretch={!wide} />;
  return wide ? (
    <Dialog {...shared} actions={footer} {...(width === undefined ? {} : { width })}>
      {children}
    </Dialog>
  ) : (
    <Drawer {...shared} placement="bottom" footer={footer}>
      {children}
    </Drawer>
  );
}
