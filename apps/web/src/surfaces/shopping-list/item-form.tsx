import {
  CATEGORY_KEYS,
  DEFAULT_CATEGORY,
  DEFAULT_QUANTITY,
  ITEM_NAME_MAX_LENGTH,
  ITEM_NOTE_MAX_LENGTH,
  UNIT_KEYS,
  type CategoryKey,
  type ShoppingItem,
  type ShoppingItemChanges,
  type ShoppingSuggestion,
  type UnitKey,
} from "@nothomealone/contracts";
import {
  Combobox,
  Field,
  FieldRow,
  Icon,
  Input,
  Select,
  Textarea,
} from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useShoppingSuggestions, type NewShoppingItem } from "../../api/shopping-list.ts";
import { formatQuantity, parseQuantity, unitOptions } from "../../shell/item-amount.ts";
import { suggestionsFor } from "./suggestions.ts";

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

/**
 * The draft with what a suggestion was last bought with: its category and unit, and its quantity
 * when it was ever bought. The note stays as typed.
 */
export function draftWithSuggestion(
  draft: ItemDraft,
  suggestion: ShoppingSuggestion,
  language: string,
): ItemDraft {
  return {
    ...draft,
    quantity:
      suggestion.lastQuantity === null
        ? draft.quantity
        : formatQuantity(suggestion.lastQuantity, language),
    unit: suggestion.unit ?? "",
    category: suggestion.category,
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

/**
 * A new item's name, suggesting the family's favourites while it is empty and, as the member types,
 * the favourites and history whose name holds the text. Any name is allowed; the list only helps.
 */
export function ItemNameField({
  name,
  hideLabel = false,
  onNameChange,
  onChoose,
}: {
  readonly name: string;
  /**
   * Quick add's one row: the label is only the field's accessible name, and "Add an item" shows
   * in the empty field instead.
   */
  readonly hideLabel?: boolean;
  readonly onNameChange: (name: string) => void;
  /** The member chose a suggestion: its name is the item's, and its fields fill the rest. */
  readonly onChoose: (suggestion: ShoppingSuggestion) => void;
}) {
  const { t } = useTranslation("shopping-list");
  const suggestions = useShoppingSuggestions();
  const shown = suggestionsFor(suggestions.data?.suggestions ?? [], name);
  return (
    <Combobox
      {...(hideLabel
        ? {
            "aria-label": t("list.itemName"),
            placeholder: t("list.addItem"),
            iconLeft: <Icon name="plus" size={16} />,
          }
        : { label: t("list.itemName") })}
      maxLength={ITEM_NAME_MAX_LENGTH}
      required
      value={name}
      openOnFocus
      options={shown.map((suggestion) => ({
        value: suggestion.name,
        label: (
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate">{suggestion.name}</span>
            {suggestion.favourite ? (
              <span
                role="img"
                aria-label={t("suggestions.favourite")}
                className="grid text-subtle-foreground"
              >
                <Icon name="star" size={14} />
              </span>
            ) : null}
          </span>
        ),
      }))}
      onChange={(event) => {
        onNameChange(event.target.value);
      }}
      onSelect={(value) => {
        const chosen = shown.find((suggestion) => suggestion.name === value);
        if (chosen === undefined) onNameChange(value);
        else onChoose(chosen);
      }}
    />
  );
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
    <div className="flex flex-col gap-4">
      {/* Each field as wide as what it holds (docs/design-system/spec.md › Forms). */}
      <FieldRow>
        <Field
          label={t("item.quantity")}
          width="xs"
          error={quantityInvalid ? t("item.quantityInvalid") : undefined}
        >
          <Input
            autoComplete="off"
            inputMode="decimal"
            value={draft.quantity}
            onChange={(event) => {
              onChange({ ...draft, quantity: event.target.value });
            }}
          />
        </Field>
        <Field label={t("item.unit")} width="sm">
          <Select
            options={unitOptions(t, UNIT_KEYS)}
            value={draft.unit}
            onChange={(value) => {
              onChange({ ...draft, unit: UNIT_KEYS.find((key) => key === value) ?? "" });
            }}
          />
        </Field>
      </FieldRow>
      <Field label={t("item.category")} width="md">
        <Select
          options={CATEGORY_KEYS.map((key) => ({ value: key, label: t(`categories.${key}`) }))}
          value={draft.category}
          onChange={(value) => {
            onChange({
              ...draft,
              category: CATEGORY_KEYS.find((key) => key === value) ?? DEFAULT_CATEGORY,
            });
          }}
        />
      </Field>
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
