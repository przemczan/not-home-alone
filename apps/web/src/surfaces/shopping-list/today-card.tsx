import type { ShoppingList } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useShoppingList, useShoppingLists } from "../../api/shopping-list.ts";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import {
  TodayCardFrame,
  TodayCardList,
  TodayCardRow,
  todayCardState,
} from "../../shell/today-card.tsx";
import { listPath, listsPath } from "./paths.ts";
import { listsToBuy } from "./today-lists.ts";

/** How many lists the card shows; the rest are one link away. */
const SHOWN_LISTS = 3;

/** How many of a list's items the card names. */
const SHOWN_ITEMS = 3;

/**
 * Shopping on Today: the lists with something left to buy, each with how many items and the first
 * few by name, and a link to the others. It reads the lists' query, which the module's live events
 * keep current.
 */
export function ShoppingListTodayCard({ module }: TodayCardProps) {
  const { t } = useTranslation("shopping-list");
  const lists = useShoppingLists();
  const toBuy = listsToBuy(lists.data?.lists ?? []);
  const hidden = toBuy.length - SHOWN_LISTS;
  return (
    <TodayCardFrame
      module={module}
      title={t("today.title")}
      state={todayCardState(lists, lists.data !== undefined, toBuy.length === 0)}
      error={lists.error}
      onRetry={() => {
        void lists.refetch();
      }}
      retrying={lists.isFetching}
      emptyTitle={t("today.none")}
      footer={
        hidden > 0 ? { label: t("today.more", { count: hidden }), href: listsPath } : undefined
      }
    >
      <TodayCardList label={t("today.title")}>
        {toBuy.slice(0, SHOWN_LISTS).map((list) => (
          <ListRow key={list.id} list={list} />
        ))}
      </TodayCardList>
    </TodayCardFrame>
  );
}

/**
 * One list's row. Its items come from the list's own query, as the list screen reads them, with
 * the member's changes still in the outbox on top, so offline the card shows the copy the list does.
 * Until they are there, or if they can't be read, the row shows its count alone.
 */
function ListRow({ list }: { readonly list: ShoppingList }) {
  const { t } = useTranslation("shopping-list");
  const details = useShoppingList(list.id);
  // The list's own count, outbox included, so it agrees with the names below it.
  const openItemCount = details.data?.list.openItemCount ?? list.openItemCount;
  const names = (details.data?.items ?? [])
    .filter((item) => item.boughtBy === null)
    .slice(0, SHOWN_ITEMS)
    .map((item) => item.name);
  return (
    <TodayCardRow
      href={listPath(list.id)}
      title={t("today.itemsOn", { count: openItemCount, list: list.name })}
      subLine={names.length === 0 ? undefined : names.join(", ")}
    />
  );
}
