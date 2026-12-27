import { shownMemberColour } from "@nothomealone/contracts";
import { Avatar, Badge, Checkbox, cn, Icon, IconButton } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { ShownItem } from "../../api/offline/overlay.ts";
import { amountOf } from "../../shell/item-amount.ts";
import { MadeThroughMark } from "../../shell/made-through.tsx";
import { rowClasses } from "./content-card.tsx";
import type { MemberLookup } from "./use-member-lookup.ts";

export interface ItemRowProps {
  /** The item as shown, `waiting` while a change of this member to it is in the outbox. */
  readonly item: ShownItem;
  readonly members: MemberLookup;
  /** Whether the checkbox ticks; false for a member who may only view, or while a tick is sent. */
  readonly canTick: boolean;
  /** Whether it stands out as new in shopping mode. */
  readonly highlighted: boolean;
  readonly onTick: (bought: boolean) => void;
  readonly onOpen: () => void;
  /** Given while the member selects items to delete: the checkbox then picks the item. */
  readonly picking?: ItemPicking;
}

export interface ItemPicking {
  readonly picked: boolean;
  /** False for an item the member may not delete, which can't be picked. */
  readonly allowed: boolean;
  readonly onToggle: () => void;
}

/**
 * One item: its checkbox named by the item, how much to buy and its note under the name, a quiet
 * mark while the member's change to it waits to be sent, the avatar of who added it, and a button
 * to its details. While selecting, the checkbox is named "Select" and the item, and the button to
 * its details goes.
 */
export function ItemRow({
  item,
  members,
  canTick,
  highlighted,
  onTick,
  onOpen,
  picking,
}: ItemRowProps) {
  const { t, i18n } = useTranslation("shopping-list");
  const bought = item.boughtBy !== null;
  const amount = amountOf(item, t, i18n.language);
  const adder = members.memberOf(item.addedBy);
  // The mark then says who added it, so the avatar doesn't say it again.
  const markNamesAdder = item.addedThrough !== undefined && item.changedThrough === undefined;
  const cantPick = picking?.allowed === false ? t("selectItems.addedByOther") : "";
  const details = [cantPick, amount, item.note ?? ""].filter((part) => part !== "");
  const name = (
    <span
      className={bought ? "wrap-anywhere text-subtle-foreground line-through" : "wrap-anywhere"}
    >
      {item.name}
    </span>
  );

  return (
    <li
      className={cn(
        rowClasses,
        "flex items-center gap-2 transition-colors duration-fast ease-out",
        // The details button brings its own space; without it the avatar keeps the row's.
        picking === undefined ? "pr-2" : "pr-4",
        highlighted ? "bg-brand-subtle" : "hover:bg-accent",
      )}
    >
      {/* The label alone names the checkbox; the amount and note only describe it. */}
      <Checkbox
        checked={picking === undefined ? bought : picking.picked}
        disabled={picking === undefined ? !canTick : !picking.allowed}
        onChange={picking === undefined ? onTick : picking.onToggle}
        label={
          picking === undefined ? (
            name
          ) : (
            <>
              <span className="sr-only">{t("selectItems.selectNamed", { name: item.name })}</span>
              <span aria-hidden="true">{name}</span>
            </>
          )
        }
        description={
          details.length > 0 ? (
            <span className="line-clamp-1 wrap-anywhere">{details.join(" · ")}</span>
          ) : undefined
        }
        className="flex min-h-row min-w-0 flex-1 gap-3 py-2.5 pl-4"
      />
      {item.waiting ? (
        <span
          role="img"
          aria-label={t("offline.waiting")}
          title={t("offline.waiting")}
          className="grid flex-none text-subtle-foreground"
        >
          <Icon name="clock" size={14} />
        </span>
      ) : null}
      {highlighted ? (
        <Badge tone="accent" size="sm" className="flex-none">
          {t("list.newBadge")}
        </Badge>
      ) : null}
      <MadeThroughMark item={item} />
      {/* Named once the members load: a name not found before then isn't one who left. */}
      {members.ready ? (
        <span
          {...(markNamesAdder
            ? {}
            : {
                role: "img",
                "aria-label": t("item.addedBy", { name: members.nameOf(item.addedBy) }),
              })}
          className="grid flex-none"
        >
          <span aria-hidden="true" className="grid">
            <Avatar
              name={adder?.displayName ?? "?"}
              size="sm"
              {...(adder === undefined ? {} : { color: shownMemberColour(adder) })}
              {...(adder?.avatarUrl == null ? {} : { src: adder.avatarUrl })}
            />
          </span>
        </span>
      ) : null}
      {picking === undefined ? (
        <IconButton
          label={t("item.openDetails", { name: item.name })}
          icon={<Icon name="chevron-right" size={16} />}
          onClick={onOpen}
        />
      ) : null}
    </li>
  );
}
