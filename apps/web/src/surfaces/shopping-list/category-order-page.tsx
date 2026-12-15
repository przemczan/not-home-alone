import type { CategoryKey } from "@nothomealone/contracts";
import { Alert, Card, Icon, IconButton, PageHeader, PageLayout } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import {
  useChangeShoppingCategoryOrder,
  useShoppingCategoryOrder,
} from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { BackLink } from "./back-link.tsx";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { orderedCategories } from "./item-text.ts";
import { NeedsConnection } from "./needs-connection.tsx";
import { OfflineBanner } from "./offline-banner.tsx";
import { useCanEdit } from "./use-can-edit.ts";

/** The order with the category at `from` swapped with its neighbour `by` places away. */
function moved(order: readonly CategoryKey[], from: number, by: -1 | 1): CategoryKey[] {
  const next = [...order];
  const to = from + by;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/**
 * The family's category order, which every list groups its items to buy by: a member who may edit
 * moves each category up or down, one place at a time, while online.
 */
export function CategoryOrderPage() {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const order = useShoppingCategoryOrder();
  const change = useChangeShoppingCategoryOrder();
  const canEdit = useCanEdit();
  const online = useOnline();
  const categories = orderedCategories(order.data?.categories);

  return (
    <PageLayout width="narrow">
      <PageHeader
        eyebrow={<BackLink />}
        title={<span id={headingId}>{t("categoryOrder.title")}</span>}
        description={t("categoryOrder.description")}
      />
      <OfflineBanner />
      <DroppedChangesNotice />
      {order.isError && order.data === undefined ? (
        <Alert tone="danger">{t("categoryOrder.loadFailed")}</Alert>
      ) : null}
      {!canEdit && order.data !== undefined ? (
        <p className="m-0 type-body-sm text-subtle-foreground">{t("categoryOrder.viewOnly")}</p>
      ) : null}
      {order.data === undefined ? null : (
        <Card padding="none">
          <ol aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {categories.map((category, index) => {
              const name = t(`categories.${category}`);
              return (
                <li
                  key={category}
                  className="flex min-h-row items-center gap-2 border-t border-solid border-border px-4 py-1 first:border-t-0"
                >
                  <span className="min-w-0 flex-1 type-body text-foreground">{name}</span>
                  {canEdit ? (
                    <>
                      <NeedsConnection offline={!online}>
                        <IconButton
                          label={t("categoryOrder.moveUp", { name })}
                          icon={<Icon name="chevron-up" size={16} />}
                          disabled={!online || index === 0 || change.isPending}
                          onClick={() => {
                            change.mutate(moved(categories, index, -1));
                          }}
                        />
                      </NeedsConnection>
                      <NeedsConnection offline={!online}>
                        <IconButton
                          label={t("categoryOrder.moveDown", { name })}
                          icon={<Icon name="chevron-down" size={16} />}
                          disabled={!online || index === categories.length - 1 || change.isPending}
                          onClick={() => {
                            change.mutate(moved(categories, index, 1));
                          }}
                        />
                      </NeedsConnection>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </Card>
      )}
      {change.isError ? (
        <Alert tone="danger">{t(commonErrorKey(change.error), { ns: "common" })}</Alert>
      ) : null}
    </PageLayout>
  );
}
