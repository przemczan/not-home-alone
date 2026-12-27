import type { StoredLink } from "@nothomealone/contracts";
import { Icon, type MenuItem } from "@nothomealone/design-system";
import { useState, type ComponentType, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useModules } from "../../api/modules.ts";
import { moduleOpenWith, type ItemActionDialogProps } from "../surfaces.ts";
import { useOnline } from "../use-online.ts";
import { useSurfaces } from "./item-actions-context.tsx";

export interface ItemActionsInput {
  readonly link: StoredLink;
  /** The item's title, as its page shows it. */
  readonly title: string;
  /** A private item is offered only the actions that take private items. */
  readonly private: boolean;
  /**
   * False for an item whose link never opens, even for its owner, such as a private note: it is
   * offered no action.
   * @defaultValue true
   */
  readonly linkable?: boolean;
  /** Text the action's dialog starts with, such as a repeating event's opened occurrence. */
  readonly suggestedText?: string;
}

export interface ItemActions {
  /** The menu items of the actions offered now, to add to the item's ⋯ menu; empty for none. */
  readonly menuItems: MenuItem[];
  /** The open action's dialog, to render beside the menu; null while none is open. */
  readonly dialog: ReactNode;
}

/**
 * The actions other modules offer on an item (docs/modules/decisions/0018-item-actions-through-the-
 * shell.md): each while its module is on and the member's permission on it meets its `needs`,
 * never the item's own module's, on a private item only those that take private items, and none
 * while the modules load. Offline each is disabled, saying so under its name. The open dialog is
 * kept in state, so a live module change doesn't close it and lose what was typed: the dialog says
 * so itself.
 */
export function useItemActions(input: ItemActionsInput): ItemActions {
  const { t } = useTranslation();
  const surfaces = useSurfaces();
  const modules = useModules();
  const online = useOnline();
  const [open, setOpen] = useState<ComponentType<ItemActionDialogProps> | undefined>(undefined);

  const offered =
    input.linkable === false || !modules.isSuccess
      ? []
      : surfaces.filter(
          (surface) =>
            surface.itemAction !== undefined &&
            surface.key !== input.link.module &&
            (!input.private || surface.itemAction.takesPrivateItems === true) &&
            moduleOpenWith(surface.key, surface.itemAction.needs, modules.data.modules),
        );

  const menuItems = offered.flatMap((surface): MenuItem[] => {
    const action = surface.itemAction;
    if (action === undefined) return [];
    const name = t(action.labelKey);
    return [
      {
        // A menu item has no description of its own, so the hint goes in its name.
        label: online ? (
          name
        ) : (
          <span className="flex flex-col">
            <span>{name}</span>{" "}
            <span className="type-caption text-subtle-foreground">
              {t("itemActions.needsConnection")}
            </span>
          </span>
        ),
        icon: <Icon name={action.icon} size={14} />,
        disabled: !online,
        // A component is a function, so the state setter is given one returning it.
        onSelect: () => {
          setOpen(() => action.Dialog);
        },
      },
    ];
  });

  const Dialog = open;
  const dialog =
    Dialog === undefined ? null : (
      <Dialog
        link={input.link}
        title={input.title}
        {...(input.suggestedText === undefined ? {} : { suggestedText: input.suggestedText })}
        onClose={() => {
          setOpen(undefined);
        }}
      />
    );

  return { menuItems, dialog };
}
