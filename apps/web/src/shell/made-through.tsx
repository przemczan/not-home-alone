import type { ThroughConnection } from "@nothomealone/contracts";
import { cn, Icon, type IconName } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../api/members.ts";
import { useFormatMoment } from "./format-moment.ts";
import { memberName } from "./member-name.ts";

/** The connections an item was added and last changed through, as its answer gives them. */
export interface MadeThrough {
  readonly addedThrough?: ThroughConnection | undefined;
  readonly changedThrough?: ThroughConnection | undefined;
}

/** A robot for an assistant, a plug for Home Assistant and other apps. */
function iconOf(connection: ThroughConnection): IconName {
  return connection.memberId === null ? "plug" : "bot";
}

/**
 * Words what a connection did: an assistant's with the member it acts as, an app's under its own
 * name alone (docs/integrations/spec.md#what-an-item-was-made-through). Undefined until the members
 * an assistant's words need load.
 */
function useMadeThroughText() {
  const { t } = useTranslation();
  const members = useMembers();
  return (did: "added" | "changed", { name, memberId }: ThroughConnection): string | undefined => {
    if (memberId === null) return t(`madeThrough.${did}By`, { connection: name });
    if (members.data === undefined) return undefined;
    const member = members.data.members.find(({ id }) => id === memberId);
    return t(`madeThrough.${did}ByMember`, {
      name: member === undefined ? t("madeThrough.unknownMember") : memberName(member, t),
      connection: name,
    });
  };
}

/**
 * The small icon in a list's row for an item last made through a connection; its words are read out
 * and show on hover. Nothing for an item no connection made.
 */
export function MadeThroughMark({
  item: { addedThrough, changedThrough },
  className,
}: {
  readonly item: MadeThrough;
  readonly className?: string;
}) {
  const textOf = useMadeThroughText();
  const connection = changedThrough ?? addedThrough;
  if (connection === undefined) return null;
  const text = textOf(changedThrough === undefined ? "added" : "changed", connection);
  if (text === undefined) return null;
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className={cn("grid flex-none text-subtle-foreground", className)}
    >
      <Icon name={iconOf(connection)} size={16} />
    </span>
  );
}

/**
 * The lines on the item itself: what it was added through, then what it was last changed through,
 * each with its time where the item keeps one. Nothing for an item no connection made.
 */
export function MadeThroughLines({
  item: { addedThrough, changedThrough },
  addedAt,
  changedAt,
  className,
}: {
  readonly item: MadeThrough;
  readonly addedAt?: string | undefined;
  readonly changedAt?: string | undefined;
  readonly className?: string;
}) {
  const textOf = useMadeThroughText();
  const formatMoment = useFormatMoment();
  if (addedThrough === undefined && changedThrough === undefined) return null;

  function line(did: "added" | "changed", connection: ThroughConnection, at?: string): ReactNode {
    const text = textOf(did, connection);
    if (text === undefined) return null;
    return (
      <p className="m-0 flex items-start gap-2.5 type-body-sm text-muted-foreground">
        <Icon name={iconOf(connection)} size={16} className="mt-0.5 text-subtle-foreground" />
        <span className="flex min-w-0 flex-col wrap-anywhere">
          {text}
          {at === undefined ? null : (
            <time dateTime={at} className="text-subtle-foreground">
              {formatMoment(at)}
            </time>
          )}
        </span>
      </p>
    );
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-3", className)}>
      {addedThrough === undefined ? null : line("added", addedThrough, addedAt)}
      {changedThrough === undefined ? null : line("changed", changedThrough, changedAt)}
    </div>
  );
}
