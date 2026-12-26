import type { Connection } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  DescriptionList,
  Dialog,
  Icon,
  useToast,
  type IconName,
} from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { useEndConnection } from "../../api/connections.ts";
import { useOnline } from "../use-online.ts";
import { connectionErrorKey, useFormatLastUsed } from "./connection-words.ts";

/** A section's title with how many connections it lists. */
export function CountedTitle({ title, count }: { readonly title: string; readonly count: number }) {
  return (
    <>
      {title}
      {count === 0 ? null : (
        <>
          {" "}
          <span className="ml-1 font-normal text-subtle-foreground">{count}</span>
        </>
      )}
    </>
  );
}

/** The grey square with an icon that stands for a connection that isn't a member's. */
export function ConnectionTile({ icon }: { readonly icon: IconName }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 flex-none place-items-center rounded-md bg-muted text-subtle-foreground"
    >
      <Icon name={icon} size={20} />
    </span>
  );
}

interface ConnectionRowProps {
  readonly connection: Pick<Connection, "name" | "lastUsedAt">;
  /** A ConnectionTile, or the avatar of the member an assistant acts as. */
  readonly lead: ReactNode;
  /** Who it belongs to and what it may reach. */
  readonly about: string;
  readonly onOpen: () => void;
}

/** One connection: its name, what it may reach and when it was last used. The whole row opens it. */
export function ConnectionRow({ connection, lead, about, onOpen }: ConnectionRowProps) {
  const { t } = useTranslation();
  const formatLastUsed = useFormatLastUsed();
  return (
    <li className="border-b border-solid border-border last:border-b-0">
      <button
        type="button"
        className="flex min-h-row w-full min-w-0 cursor-pointer items-center gap-3.5 border-0 bg-transparent px-4 py-3 text-left text-foreground hover:bg-accent focus-ring-inset"
        onClick={onOpen}
      >
        {lead}
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 md:flex-row md:items-center">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="type-body wrap-anywhere text-foreground">{connection.name}</span>
            <span className="type-body-sm wrap-anywhere text-subtle-foreground">{about}</span>
          </span>
          <span className="flex-none type-body-sm text-muted-foreground md:w-60">
            {connection.lastUsedAt === null
              ? t("settings.integrations.neverUsed")
              : t("settings.integrations.used", { when: formatLastUsed(connection.lastUsedAt) })}
          </span>
        </span>
        <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
      </button>
    </li>
  );
}

/** When a connection was made and by whom, and when it was last used, at the top of its dialog. */
export function ConnectionDetails({
  connection,
  madeBy,
  madeLabel,
}: {
  readonly connection: Pick<Connection, "createdAt" | "lastUsedAt">;
  /** The maker's name; left out when it can't be known, or is the member reading. */
  readonly madeBy?: string | undefined;
  /** "Made by" unless given. */
  readonly madeLabel?: string;
}) {
  const { t, i18n } = useTranslation();
  const formatLastUsed = useFormatLastUsed();
  const madeOn = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long" }).format(
    new Date(connection.createdAt),
  );
  return (
    <DescriptionList
      labelWidth={132}
      items={[
        {
          label: madeLabel ?? t("settings.integrations.details.madeBy"),
          value:
            madeBy === undefined
              ? madeOn
              : t("settings.integrations.details.madeByOn", { name: madeBy, date: madeOn }),
        },
        {
          label: t("settings.integrations.details.lastUsed"),
          value:
            connection.lastUsedAt === null
              ? t("settings.integrations.neverUsed")
              : formatLastUsed(connection.lastUsedAt),
        },
      ]}
    />
  );
}

/** Says that connections need the server, wherever one can't be seen or changed offline. */
export function OfflineAlert() {
  const { t } = useTranslation();
  return (
    <Alert tone="info" title={t("settings.integrations.offline.title")}>
      {t("settings.integrations.offline.body")}
    </Alert>
  );
}

/** End, in the footer of a connection's dialog; EndConnectionDialog asks first. */
export function EndButton({
  disabled = false,
  onEnd,
}: {
  readonly disabled?: boolean;
  readonly onEnd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="danger-ghost"
      iconLeft={<Icon name="x" size={14} />}
      disabled={disabled}
      onClick={onEnd}
    >
      {t("settings.integrations.end")}
    </Button>
  );
}

interface EndConnectionDialogProps {
  readonly connection: Pick<Connection, "id" | "name">;
  /** The caller's own way to end it: an admin ends any connection, a member their assistants. */
  readonly end: ReturnType<typeof useEndConnection>;
  readonly title: string;
  readonly body: string;
  readonly onClose: () => void;
}

/** Asks before ending a connection, as it can't be undone; a refusal stays in it. */
export function EndConnectionDialog({
  connection,
  end,
  title,
  body,
  onClose,
}: EndConnectionDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const online = useOnline();
  return (
    <Dialog
      tone="danger"
      title={title}
      description={body}
      closeLabel={t("settings.integrations.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("settings.integrations.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={end.isPending}
            disabled={!online}
            onClick={() => {
              end.mutate(connection.id, {
                onSuccess: () => {
                  toast.show({
                    tone: "success",
                    title: t("settings.integrations.ended", { name: connection.name }),
                  });
                  onClose();
                },
              });
            }}
          >
            {t("settings.integrations.endConfirm")}
          </Button>
        </>
      }
    >
      {!online ? (
        <OfflineAlert />
      ) : end.error === null ? null : (
        <Alert tone="danger">{t(connectionErrorKey(end.error))}</Alert>
      )}
    </Dialog>
  );
}
