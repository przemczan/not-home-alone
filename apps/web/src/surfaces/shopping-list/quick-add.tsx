import { ITEM_NAME_MAX_LENGTH, QUICK_ADD_MAX_NAMES } from "@nothomealone/contracts";
import { Alert, Button, Disclosure, Icon, Input, Textarea } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAddShoppingItem, useAddShoppingItems } from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { defaultDraft, ItemFields, newItemOf, readDraft } from "./item-form.tsx";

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
        <h2 id={headingId} className="m-0 type-section-title text-fg-1">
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
          <Input
            label={t("list.itemName")}
            autoComplete="off"
            maxLength={ITEM_NAME_MAX_LENGTH}
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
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
      {addItem.isError ? (
        <Alert tone="danger">{t(commonErrorKey(addItem.error), { ns: "common" })}</Alert>
      ) : null}
    </form>
  );
}

function AddSeveralForm({ listId }: { readonly listId: string }) {
  const { t } = useTranslation("shopping-list");
  const addItems = useAddShoppingItems(listId);
  const [text, setText] = useState("");
  const names = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const tooMany = names.length > QUICK_ADD_MAX_NAMES;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (names.length === 0 || tooMany) return;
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
        {...(tooMany
          ? { error: t("quickAdd.tooMany", { count: names.length, max: QUICK_ADD_MAX_NAMES }) }
          : {})}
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
          disabled={tooMany}
          iconLeft={<Icon name="plus" size={14} />}
        >
          {t("quickAdd.addAll")}
        </Button>
      </div>
      {addItems.isError ? (
        <Alert tone="danger">{t(commonErrorKey(addItems.error), { ns: "common" })}</Alert>
      ) : null}
    </form>
  );
}
