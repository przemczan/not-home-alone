import { Alert, Badge, Card, cn, EmptyState, Icon } from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ShownItem } from "../../api/offline/overlay.ts";
import { useShoppingCategoryOrder, useTickShoppingItem } from "../../api/shopping-list.ts";
import { ClearBought } from "./clear-bought.tsx";
import { ContentCard, LoadingRows, RowList } from "./content-card.tsx";
import { ItemDetails } from "./item-details.tsx";
import { ItemRow } from "./item-row.tsx";
import { groupByCategory } from "./item-text.ts";
import { listErrorText } from "./list-errors.ts";
import type { ItemSelection } from "./use-item-selection.ts";
import { useMemberLookup } from "./use-member-lookup.ts";

export interface ItemsProps {
  readonly listId: string;
  /** The items as shown, with the member's changes still in the outbox. */
  readonly items: readonly ShownItem[];
  readonly canEdit: boolean;
  /** Whether the Bought group is open, as this device remembers it. */
  readonly showBought: boolean;
  readonly onShowBoughtChange: (show: boolean) => void;
  /** Whether an item stands out as new in shopping mode. */
  readonly isNew: (item: ShownItem) => boolean;
  /** The member ticked or opened the item: it no longer stands out. */
  readonly onSeen: (itemId: string) => void;
  /** The items picked to delete, while the member selects them. */
  readonly selection: ItemSelection;
}

/**
 * The items: those to buy under their categories, in the family's order; then those bought, in a
 * group the member opens and closes. Each opens its details. While selecting, a checkbox picks its
 * item instead, and the bought items all show, so none is picked unseen.
 */
export function Items({
  listId,
  items,
  canEdit,
  showBought,
  onShowBoughtChange,
  isNew,
  onSeen,
  selection,
}: ItemsProps) {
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
        {...(selection.active
          ? {
              picking: {
                picked: selection.isPicked(item),
                allowed: selection.mayPick(item),
                onToggle: () => {
                  selection.toggle(item);
                },
              },
            }
          : {})}
      />
    );
  }

  return (
    // The heading names the region for a screen reader; the groups' own headings show.
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h2 id={headingId} className="sr-only">
        {t("list.items")}
      </h2>
      {items.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon="shopping-cart"
            title={t("list.emptyTitle")}
            description={t(canEdit ? "list.empty" : "list.emptyViewOnly")}
            compact
          />
        </ContentCard>
      ) : null}
      {order.isPending && toBuy.length > 0 ? (
        <ContentCard>
          <LoadingRows label={t("list.loading")} rows={Math.min(toBuy.length, 5)} />
        </ContentCard>
      ) : null}
      {/* Grouped once the order is in, or failed to come, so the groups don't jump about. */}
      {(order.isPending ? [] : groupByCategory(toBuy, order.data?.categories)).map((group) => (
        <Group key={group.category} title={t(`categories.${group.category}`)}>
          {group.items.map(row)}
        </Group>
      ))}
      {selection.active && bought.length > 0 ? (
        <Group title={t("list.bought")}>{bought.map(row)}</Group>
      ) : null}
      {!selection.active && bought.length > 0 ? (
        <BoughtGroup
          count={bought.length}
          open={showBought}
          onOpenChange={onShowBoughtChange}
          clear={
            canEdit ? <ClearBought listId={listId} itemIds={bought.map((item) => item.id)} /> : null
          }
        >
          {bought.map(row)}
        </BoughtGroup>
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
function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const headingId = useId();
  return (
    <div className="flex flex-col gap-2">
      <h3 id={headingId} className="m-0 type-label text-muted-foreground">
        {title}
      </h3>
      <ContentCard>
        <RowList labelledBy={headingId}>{children}</RowList>
      </ContentCard>
    </div>
  );
}

/**
 * The bought items, folded into one card at the end: its heading is the button that opens and
 * closes it, with how many there are. Open, it shows their rows, as a list named "Bought", and
 * then Clear bought items, for a member who may change the list.
 */
function BoughtGroup({
  count,
  open,
  onOpenChange,
  clear,
  children,
}: {
  readonly count: number;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly clear: ReactNode;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation("shopping-list");
  const titleId = useId();
  const bodyId = useId();
  return (
    <Card padding="none" bodyClassName="rounded-inherit">
      <h3 className="m-0 rounded-inherit">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => {
            onOpenChange(!open);
          }}
          className={cn(
            "flex min-h-row w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-4 py-2.5 text-left type-label text-foreground hover:bg-accent focus-ring-inset",
            // Open, its rows come under it, so only its top corners follow the card's.
            open ? "rounded-t-inherit" : "rounded-inherit",
          )}
        >
          <Icon name="check-check" size={16} className="flex-none text-subtle-foreground" />
          {/* The space keeps the name "Bought 3" for a screen reader; the flex row ignores it. */}
          <span id={titleId}>{t("list.bought")}</span> <Badge size="sm">{count}</Badge>
          <Icon
            name="chevron-down"
            size={16}
            className={cn(
              "ml-auto flex-none text-subtle-foreground transition-transform duration-fast ease-out",
              open && "rotate-180",
            )}
          />
        </button>
      </h3>
      {open ? (
        <div id={bodyId} className="rounded-b-inherit border-t border-solid border-border">
          {/* The last row's corners follow the card's only when nothing comes under it. */}
          <div className={clear === null ? "rounded-b-inherit" : undefined}>
            <RowList labelledBy={titleId}>{children}</RowList>
          </div>
          {clear === null ? null : (
            <div className="flex border-t border-solid border-border px-2 py-2">{clear}</div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
