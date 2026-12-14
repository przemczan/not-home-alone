import { ITEM_NAME_MAX_LENGTH, QUICK_ADD_MAX_NAMES } from "@nothomealone/contracts";
import { Alert, Button, Disclosure, Icon, Textarea } from "@nothomealone/design-system";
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
 * Adding to the list: one item by name, where Enter adds it, with its other fields folded away;
 * or several at once, one name per line.
 */
export function QuickAdd({ listId }: { readonly listId: string }) {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const [several, setSeveral] = useState(false);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {t("list.addItem")}
        </h2>
        <Button
          variant="ghost"
          onClick={() => {
            setSeveral(!several);
          }}
        >
          {t(several ? "quickAdd.one" : "quickAdd.several")}
        </Button>
      </div>
      {several ? <AddSeveralForm listId={listId} /> : <AddOneForm listId={listId} />}
    </section>
  );
}

function AddOneForm({ listId }: { readonly listId: string }) {
  const { t, i18n } = useTranslation("shopping-list");
  const addItem = useAddShoppingItem(listId);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState(() => defaultDraft(i18n.language));
  const [tried, setTried] = useState(false);
  const fields = readDraft(draft);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    const trimmed = name.trim();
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
    <form onSubmit={submit} className="flex flex-col gap-3">
      {/* The field and its button share one row at every width, a phone's included. */}
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <ItemNameField
            name={name}
            onNameChange={setName}
            onChoose={(suggestion) => {
              setName(suggestion.name);
              setDraft(draftWithSuggestion(draft, suggestion, i18n.language));
            }}
          />
        </div>
        <Button
          type="submit"
          loading={addItem.isPending}
          iconLeft={<Icon name="plus" size={14} />}
          className="flex-none"
        >
          {t("list.addItem")}
        </Button>
      </div>
      <Disclosure title={t("quickAdd.moreDetails")}>
        <ItemFields
          draft={draft}
          onChange={setDraft}
          quantityInvalid={tried && fields === undefined}
        />
      </Disclosure>
      {addItem.isError ? <Alert tone="danger">{listErrorText(addItem.error, t)}</Alert> : null}
    </form>
  );
}

function AddSeveralForm({ listId }: { readonly listId: string }) {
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (names.length === 0 || error !== undefined) return;
    addItems.mutate(names, {
      onSuccess: () => {
        setText("");
      },
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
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
      <div className="flex">
        <Button
          type="submit"
          loading={addItems.isPending}
          disabled={error !== undefined}
          iconLeft={<Icon name="plus" size={14} />}
        >
          {t("quickAdd.addAll")}
        </Button>
      </div>
      {addItems.isError ? <Alert tone="danger">{listErrorText(addItems.error, t)}</Alert> : null}
    </form>
  );
}
