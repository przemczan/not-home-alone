import {
  documentSharings,
  type DocumentSharing,
  type FamilyDocument,
} from "@nothomealone/contracts";
import {
  Alert,
  FormDialog,
  Icon,
  RadioGroup,
  type RadioGroupOption,
} from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useShareDocument } from "../../api/documents.ts";
import { useOnline } from "../../shell/use-online.ts";
import { OfflineNote, SaveError } from "./document-form.tsx";
import { MemberChecks, withPicked } from "./member-checks.tsx";
import type { People } from "./use-people.ts";

/**
 * Who sees a document: its owner alone, the family, or the members chosen. It names those a change
 * hides it from before it is saved. Once its owner is removed it has nobody to be private for.
 */
export function SharingDialog({
  document,
  people,
  onSaved,
  onClose,
}: {
  readonly document: FamilyDocument;
  readonly people: People;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation("documents");
  const online = useOnline();
  const share = useShareDocument(document.id);
  const [sharing, setSharing] = useState<DocumentSharing>(document.sharing);
  const [chosen, setChosen] = useState<readonly string[]>(document.chosenMemberIds);
  const [checked, setChecked] = useState(false);
  const owner = people.person(document.ownerId);
  const members = withPicked(
    people.everyone.filter((member) => member.id !== document.ownerId),
    document.chosenMemberIds,
    people.person,
  );
  const chosenMemberIds = sharing === "chosen" ? [...chosen] : [];
  const unchanged =
    sharing === document.sharing && sameMembers(chosenMemberIds, document.chosenMemberIds);
  const nobodyChosen = sharing === "chosen" && chosen.length === 0;

  const seeItThen = people.seers({ ownerId: document.ownerId, sharing, chosenMemberIds });
  // The family hides it from nobody, which `seers` can't tell until who has access is known.
  const loseIt =
    nobodyChosen || sharing === "family"
      ? []
      : people
          .seers(document)
          .filter((member) => seeItThen.every((candidate) => candidate.id !== member.id));
  const names = loseIt.filter((member) => !member.isYou).map((member) => member.name);

  function submit() {
    setChecked(true);
    if (nobodyChosen) return;
    share.mutate({ sharing, chosenMemberIds }, { onSuccess: onSaved });
  }

  const options: RadioGroupOption[] = [
    ...(document.actions.makePrivate
      ? [
          {
            value: "private",
            label: t("sharing.private"),
            description: t("sharing.privateHint"),
            icon: <Icon name="lock" size={20} />,
          },
        ]
      : []),
    {
      value: "family",
      label: t("sharing.family"),
      description: t("sharing.familyHint"),
      icon: <Icon name="users" size={20} />,
    },
    {
      value: "chosen",
      label: t("sharing.chosen"),
      description: t(owner.removed ? "sharing.chosenHintRemoved" : "sharing.chosenHint"),
      icon: <Icon name="user" size={20} />,
    },
  ];

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sharing.title")}
      description={document.title}
      primary={{
        label:
          sharing === "private"
            ? t("sharing.makePrivate")
            : sharing === "family"
              ? t("sharing.shareWithFamily")
              : t("sharing.shareWithChosen", { count: chosen.length }),
        loading: share.isPending,
        disabled: !online || (unchanged && !nobodyChosen),
      }}
      cancelLabel={t("form.cancel")}
      closeLabel={t("form.close")}
      error={<SaveError error={share.error} />}
      onSubmit={submit}
    >
      {owner.removed ? (
        <Alert tone="info">{t("sharing.ownerRemoved", { name: owner.name })}</Alert>
      ) : null}
      <RadioGroup
        variant="card"
        aria-label={t("sharing.title")}
        value={sharing}
        options={options}
        onChange={(value) => {
          const picked = documentSharings.find((candidate) => candidate === value);
          if (picked !== undefined) setSharing(picked);
        }}
      />
      {sharing !== "chosen" ? null : members.length > 0 ? (
        <MemberChecks
          label={t("sharing.members")}
          members={members}
          picked={chosen}
          onChange={setChosen}
        />
      ) : people.accessKnown ? (
        <p className="m-0 type-body-sm text-muted-foreground">{t("sharing.noneToPick")}</p>
      ) : null}
      {checked && nobodyChosen && members.length > 0 ? (
        <p role="alert" className="m-0 type-body-sm text-destructive-text">
          {t("sharing.needsMember")}
        </p>
      ) : null}
      {loseIt.length === 0 ? null : (
        <Alert tone="warning">
          {names.length === 0
            ? null
            : t("sharing.loseSight", {
                names: new Intl.ListFormat(i18n.language).format(names),
              })}{" "}
          {loseIt.some((member) => member.isYou) ? t("sharing.leavesYou") : null}
        </Alert>
      )}
      <OfflineNote online={online} />
    </FormDialog>
  );
}

function sameMembers(some: readonly string[], others: readonly string[]): boolean {
  return some.length === others.length && some.every((memberId) => others.includes(memberId));
}
