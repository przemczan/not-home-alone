import type { CategoryKey } from "@nothomealone/contracts";
import { Alert, cn, Icon, IconButton, PageHeader, PageLayout } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import {
  useChangeShoppingCategoryOrder,
  useShoppingCategoryOrder,
} from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { BackLink } from "./back-link.tsx";
import { ContentCard, LoadFailed, LoadingRows, rowClasses, RowList } from "./content-card.tsx";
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
    <PageLayout
      width="narrow"
      header={
        <PageHeader
          eyebrow={<BackLink />}
          title={<span id={headingId}>{t("categoryOrder.title")}</span>}
          description={t("categoryOrder.description")}
        />
      }
    >
      <OfflineBanner />
      <DroppedChangesNotice />
      {!canEdit && order.data !== undefined ? (
        <p className="m-0 type-body-sm text-subtle-foreground">{t("categoryOrder.viewOnly")}</p>
      ) : null}
      <ContentCard>
        {order.data === undefined ? (
          order.isError ? (
            <LoadFailed
              title={t("categoryOrder.loadFailed")}
              retrying={order.isFetching}
              onRetry={() => {
                void order.refetch();
              }}
            />
          ) : (
            <LoadingRows label={t("categoryOrder.loading")} rows={6} />
          )
        ) : (
          <RowList labelledBy={headingId} ordered>
            {categories.map((category, index) => {
              const name = t(`categories.${category}`);
              return (
                <li key={category} className={cn(rowClasses, "flex items-center gap-2 px-4 py-1")}>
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
          </RowList>
        )}
      </ContentCard>
      {change.isError ? (
        <Alert tone="danger">{t(commonErrorKey(change.error), { ns: "common" })}</Alert>
      ) : null}
    </PageLayout>
  );
}
