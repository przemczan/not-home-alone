import { Alert, Card, EmptyState } from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ShownItem } from "../../api/offline/overlay.ts";
import { useShoppingCategoryOrder, useTickShoppingItem } from "../../api/shopping-list.ts";
import { ClearBought } from "./clear-bought.tsx";
import { ItemDetails } from "./item-details.tsx";
import { ItemRow } from "./item-row.tsx";
import { groupByCategory } from "./item-text.ts";
import { listErrorText } from "./list-errors.ts";
import { useMemberLookup } from "./use-member-lookup.ts";

export interface ItemsProps {
  readonly listId: string;
  /** The items as shown, with the member's changes still in the outbox. */
  readonly items: readonly ShownItem[];
  readonly canEdit: boolean;
  /** Whether the bought items show, as this device remembers it. */
  readonly showBought: boolean;
  /** Whether an item stands out as new in shopping mode. */
  readonly isNew: (item: ShownItem) => boolean;
  /** The member ticked or opened the item: it no longer stands out. */
  readonly onSeen: (itemId: string) => void;
}

/**
 * The items: those to buy under their categories, in the family's order; then those bought, unless
 * the member hid them. Each opens its details.
 */
export function Items({ listId, items, canEdit, showBought, isNew, onSeen }: ItemsProps) {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const members = useMemberLookup();
  const order = useShoppingCategoryOrder();
  const tick = useTickShoppingItem(listId);
  const [openItemId, setOpenItemId] = useState<string | undefined>(undefined);
  const toBuy = items.filter((item) => item.boughtBy === null);
  const bought = items.filter((item) => item.boughtBy !== null);
  // An item deleted meanwhile, here or by another member, closes its details.
  const openItem = items.find((item) => item.id === openItemId);

  function row(item: ShownItem) {
    return (
      <ItemRow
        key={item.id}
        item={item}
        members={members}
        canTick={canEdit && !tick.isPending}
        highlighted={isNew(item)}
        onTick={(checked) => {
          onSeen(item.id);
          tick.mutate({ itemId: item.id, itemName: item.name, bought: checked });
        }}
        onOpen={() => {
          onSeen(item.id);
          setOpenItemId(item.id);
        }}
      />
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-foreground">
        {t("list.items")}
      </h2>
      {items.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="shopping-cart"
            title={t(canEdit ? "list.empty" : "list.emptyViewOnly")}
            compact
          />
        </Card>
      ) : null}
      {/* Grouped once the order is in, or failed to come, so the groups don't jump about. */}
      {(order.isPending ? [] : groupByCategory(toBuy, order.data?.categories)).map((group) => (
        <Group key={group.category} title={t(`categories.${group.category}`)}>
          {group.items.map(row)}
        </Group>
      ))}
      {bought.length > 0 && showBought ? (
        <Group
          title={t("list.bought")}
          action={canEdit ? <ClearBought listId={listId} count={bought.length} /> : null}
        >
          {bought.map(row)}
        </Group>
      ) : null}
      {bought.length > 0 && !showBought ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 type-body-sm text-subtle-foreground">
            {t("showBought.hidden", { count: bought.length })}
          </p>
          {canEdit ? <ClearBought listId={listId} count={bought.length} /> : null}
        </div>
      ) : null}
      {tick.isError ? <Alert tone="danger">{listErrorText(tick.error, t)}</Alert> : null}
      {openItem === undefined ? null : (
        <ItemDetails
          key={openItem.id}
          listId={listId}
          item={openItem}
          members={members}
          canEdit={canEdit}
          onClose={() => {
            setOpenItemId(undefined);
          }}
        />
      )}
    </section>
  );
}

/** A heading and the rows under it, as a list named by the heading. */
function Group({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={headingId} className="m-0 type-label text-muted-foreground">
          {title}
        </h3>
        {action}
      </div>
      <Card padding="none">
        <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
          {children}
        </ul>
      </Card>
    </div>
  );
}
