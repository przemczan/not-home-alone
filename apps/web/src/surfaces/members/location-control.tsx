import type { Member, SignedInMember } from "@nothomealone/contracts";
import { Alert, Button, Icon, Switch, useToast } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useLocationControl,
  useLocationSharing,
  useSetLocationControl,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { DeleteLocationHistoryDialog } from "../../shell/delete-location-history-dialog.tsx";
import { actionError } from "./member-section-parts.tsx";

/**
 * A Child's Location on their Permissions tab, for a Parent: "Decides about their own location",
 * which acts at once, and, while the Child doesn't decide, deleting the Child's history.
 */
export function LocationControl({
  viewer,
  child,
}: {
  readonly viewer: SignedInMember;
  readonly child: Member;
}) {
  const { t } = useTranslation("location");
  const control = useLocationControl(child.id);
  if (control.isError) {
    return <Alert tone="danger">{t("control.loadFailed", { name: child.displayName })}</Alert>;
  }
  if (control.isPending) return null;
  return (
    <LocationControlRows viewer={viewer} child={child} decides={control.data.decidesOwnLocation} />
  );
}

function LocationControlRows({
  viewer,
  child,
  decides,
}: {
  readonly viewer: SignedInMember;
  readonly child: Member;
  readonly decides: boolean;
}) {
  const { t, i18n } = useTranslation("location");
  const { t: tAccounts } = useTranslation("accounts");
  const toast = useToast();
  const members = useMembers();
  const historyDays = useLocationSharing().data?.historyDays;
  const setControl = useSetLocationControl(child.id);
  const [deleting, setDeleting] = useState(false);
  const name = child.displayName;
  const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });

  // The server tells every other Parent, and the Child too when it is taken back.
  const otherParents = (members.data?.members ?? [])
    .filter(
      (member) => member.role === "parent" && member.state === "active" && member.id !== viewer.id,
    )
    .map((member) => member.displayName);

  function change(next: boolean) {
    setControl.mutate(next, {
      onSuccess: () => {
        const told = next ? otherParents : [name, ...otherParents];
        toast.show({
          tone: "success",
          title: next ? t("control.turnedOn", { name }) : t("control.turnedOff", { name }),
          ...(told.length === 0
            ? {}
            : { description: t("control.told", { names: list.format(told), count: told.length }) }),
        });
      },
      onError: (error) => {
        toast.show({ tone: "danger", title: actionError(error, tAccounts) });
      },
    });
  }

  let kept: string;
  if (historyDays === undefined) kept = t("control.history.recorded");
  else if (historyDays === 0) kept = t("control.history.keptNewestOnly");
  else kept = t("control.history.kept", { count: historyDays });

  return (
    <div className="flex min-w-0 flex-col gap-4 border-0 border-t border-solid border-border pt-4">
      <Switch
        label={t("control.title")}
        description={t("control.description", { name })}
        checked={decides}
        disabled={setControl.isPending}
        onChange={change}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <p className="m-0 type-label text-foreground">{t("control.history.title")}</p>
          <p className="m-0 type-caption text-subtle-foreground">
            {decides ? t("control.history.childDecides", { name }) : kept}
          </p>
        </div>
        <Button
          variant="danger-ghost"
          // The label holds the Child's name, which may be long: it wraps instead of widening the page.
          className="h-auto min-h-control-md max-w-full whitespace-normal border-destructive py-2 text-left"
          iconLeft={<Icon name="trash-2" size={14} />}
          // Once the Child decides, their history is theirs alone to delete.
          disabled={decides}
          onClick={() => {
            setDeleting(true);
          }}
        >
          {t("control.history.delete", { name })}
        </Button>
      </div>
      {deleting ? (
        <DeleteLocationHistoryDialog
          memberId={child.id}
          title={t("control.deleteDialog.title", { name })}
          body={t("control.deleteDialog.body", { name })}
          onClose={() => {
            setDeleting(false);
          }}
          onDeleted={() => {
            toast.show({ tone: "success", title: t("control.history.deleted", { name }) });
          }}
        />
      ) : null}
    </div>
  );
}
