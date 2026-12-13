import {
  CATEGORY_KEYS,
  DEFAULT_CATEGORY,
  DEFAULT_QUANTITY,
  ITEM_NOTE_MAX_LENGTH,
  UNIT_KEYS,
  type CategoryKey,
  type ShoppingItem,
  type ShoppingItemChanges,
  type UnitKey,
} from "@nothomealone/contracts";
import { Input, Select, Textarea } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { NewShoppingItem } from "../../api/shopping-list.ts";
import { formatQuantity, parseQuantity, unitOptions } from "./item-text.ts";

/** An item's fields but its name, as typed: the quantity stays text until it is sent. */
export interface ItemDraft {
  readonly quantity: string;
  /** Empty for no unit. */
  readonly unit: UnitKey | "";
  readonly category: CategoryKey;
  readonly note: string;
}

/** The fields a new item starts with: the server's defaults. */
export function defaultDraft(language: string): ItemDraft {
  return {
    quantity: formatQuantity(DEFAULT_QUANTITY, language),
    unit: "",
    category: DEFAULT_CATEGORY,
    note: "",
  };
}

/** The fields of an item as they are now. */
export function draftOf(item: ShoppingItem, language: string): ItemDraft {
  return {
    quantity: formatQuantity(item.quantity, language),
    unit: item.unit ?? "",
    category: item.category,
    note: item.note ?? "",
  };
}

interface ReadDraft {
  readonly quantity: number;
  readonly unit: UnitKey | null;
  readonly category: CategoryKey;
  readonly note: string | null;
}

/** The draft as the server takes it, or undefined while the quantity isn't a valid one. */
export function readDraft(draft: ItemDraft): ReadDraft | undefined {
  const quantity = parseQuantity(draft.quantity);
  if (quantity === undefined) return undefined;
  const note = draft.note.trim();
  return {
    quantity,
    unit: draft.unit === "" ? null : draft.unit,
    category: draft.category,
    note: note === "" ? null : note,
  };
}

/** A new item: its name, and only the fields that differ from the defaults. */
export function newItemOf(name: string, fields: ReadDraft): NewShoppingItem {
  return {
    name,
    ...(fields.quantity === DEFAULT_QUANTITY ? {} : { quantity: fields.quantity }),
    ...(fields.unit === null ? {} : { unit: fields.unit }),
    ...(fields.category === DEFAULT_CATEGORY ? {} : { category: fields.category }),
    ...(fields.note === null ? {} : { note: fields.note }),
  };
}

/** Only what changed: empty when nothing did. A cleared unit or note is sent as null. */
export function changesOf(
  item: ShoppingItem,
  name: string,
  fields: ReadDraft,
): ShoppingItemChanges {
  return {
    ...(name === item.name ? {} : { name }),
    ...(fields.quantity === item.quantity ? {} : { quantity: fields.quantity }),
    ...(fields.unit === item.unit ? {} : { unit: fields.unit }),
    ...(fields.category === item.category ? {} : { category: fields.category }),
    ...(fields.note === item.note ? {} : { note: fields.note }),
  };
}

/** The quantity, unit, category and note of an item, for adding one or editing it. */
export function ItemFields({
  draft,
  onChange,
  quantityInvalid,
}: {
  readonly draft: ItemDraft;
  readonly onChange: (draft: ItemDraft) => void;
  /** Whether to say the quantity isn't a valid one, once the member tried to send it. */
  readonly quantityInvalid: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={t("item.quantity")}
          autoComplete="off"
          inputMode="decimal"
          required
          value={draft.quantity}
          error={quantityInvalid ? t("item.quantityInvalid") : undefined}
          onChange={(event) => {
            onChange({ ...draft, quantity: event.target.value });
          }}
        />
        <Select
          label={t("item.unit")}
          options={unitOptions(t, UNIT_KEYS)}
          value={draft.unit}
          onChange={(value) => {
            onChange({ ...draft, unit: UNIT_KEYS.find((key) => key === value) ?? "" });
          }}
        />
      </div>
      <Select
        label={t("item.category")}
        options={CATEGORY_KEYS.map((key) => ({ value: key, label: t(`categories.${key}`) }))}
        value={draft.category}
        onChange={(value) => {
          onChange({
            ...draft,
            category: CATEGORY_KEYS.find((key) => key === value) ?? DEFAULT_CATEGORY,
          });
        }}
      />
      <Textarea
        label={t("item.note")}
        rows={2}
        maxLength={ITEM_NOTE_MAX_LENGTH}
        value={draft.note}
        onChange={(event) => {
          onChange({ ...draft, note: event.target.value });
        }}
      />
    </div>
  );
}
