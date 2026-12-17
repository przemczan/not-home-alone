import { ITEM_NAME_MAX_LENGTH, QUICK_ADD_MAX_NAMES } from "@nothomealone/contracts";
import { Alert, Button, FormDialog, Icon, IconButton, Textarea } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { quickAddNames, useAddShoppingItem, useAddShoppingItems } from "../../api/shopping-list.ts";
import {
  defaultDraft,
  draftWithSuggestion,
  ItemFields,
  ItemNameField,
  newItemOf,
  readDraft,
} from "./item-form.tsx";
import { listErrorText } from "./list-errors.ts";

/**
 * Adding one item to the list, in one row: its name, where Enter adds it, a button that unfolds
 * its other fields under the row, and Add. Several at once are added from the list's menu.
 */
export function QuickAdd({ listId }: { readonly listId: string }) {
  const { t, i18n } = useTranslation("shopping-list");
  const addItem = useAddShoppingItem(listId);
  const detailsId = useId();
  const [name, setName] = useState("");
  const [draft, setDraft] = useState(() => defaultDraft(i18n.language));
  const [tried, setTried] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const fields = readDraft(draft);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    const trimmed = name.trim();
    // A quantity it can't read is said under its field, so the details unfold to show why.
    if (fields === undefined) setDetailsOpen(true);
    if (trimmed === "" || fields === undefined) return;
    addItem.mutate(newItemOf(trimmed, fields), {
      onSuccess: () => {
        setName("");
        setDraft(defaultDraft(i18n.language));
        setTried(false);
      },
    });
  }

  return (
    <form onSubmit={submit} aria-label={t("list.addItem")} className="flex flex-col gap-3">
      {/* The field and its buttons share one row at every width, a phone's included. */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <ItemNameField
            name={name}
            hideLabel
            onNameChange={setName}
            onChoose={(suggestion) => {
              setName(suggestion.name);
              setDraft(draftWithSuggestion(draft, suggestion, i18n.language));
            }}
          />
        </div>
        <IconButton
          label={t("quickAdd.moreDetails")}
          icon={<Icon name="sliders-horizontal" size={16} />}
          aria-expanded={detailsOpen}
          aria-controls={detailsId}
          onClick={() => {
            setDetailsOpen(!detailsOpen);
          }}
        />
        <Button
          type="submit"
          loading={addItem.isPending}
          iconLeft={<Icon name="plus" size={14} />}
          className="flex-none"
        >
          {t("quickAdd.add")}
        </Button>
      </div>
      <div id={detailsId} hidden={!detailsOpen}>
        {detailsOpen ? (
          <ItemFields
            draft={draft}
            onChange={setDraft}
            quantityInvalid={tried && fields === undefined}
          />
        ) : null}
      </div>
      {addItem.isError ? <Alert tone="danger">{listErrorText(addItem.error, t)}</Alert> : null}
    </form>
  );
}

/**
 * Adding several items at once, one name per line, in a form dialog that closes once they are
 * on the list. Rendered only while open, so each opening starts empty.
 */
export function AddSeveralForm({
  listId,
  onClose,
}: {
  readonly listId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("shopping-list");
  const addItems = useAddShoppingItems(listId);
  const [text, setText] = useState("");
  // As the list will have them: a name given again, whatever the case, comes in once.
  const names = quickAddNames(text.split("\n"));
  const tooMany = names.length > QUICK_ADD_MAX_NAMES;
  // Refused here rather than sent: the server would refuse it, and it would show as a change
  // that couldn't be applied.
  const tooLong = names.find((name) => name.length > ITEM_NAME_MAX_LENGTH);
  const error = tooMany
    ? t("quickAdd.tooMany", { count: names.length, max: QUICK_ADD_MAX_NAMES })
    : tooLong === undefined
      ? undefined
      : t("quickAdd.tooLong", { name: tooLong, max: ITEM_NAME_MAX_LENGTH });

  function submit() {
    if (names.length === 0 || error !== undefined) return;
    addItems.mutate(names, { onSuccess: onClose });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("listMenu.addSeveral")}
      primary={{
        label: t("quickAdd.addAll"),
        loading: addItems.isPending,
        disabled: error !== undefined,
      }}
      cancelLabel={t("listDialog.cancel")}
      closeLabel={t("listDialog.close")}
      error={
        addItems.isError ? <Alert tone="danger">{listErrorText(addItems.error, t)}</Alert> : null
      }
      onSubmit={submit}
    >
      <Textarea
        label={t("quickAdd.names")}
        hint={t("quickAdd.namesHint", { max: QUICK_ADD_MAX_NAMES })}
        {...(error === undefined ? {} : { error })}
        rows={5}
        required
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
    </FormDialog>
  );
}
