import { isAppPath, type ResolvedLink } from "@nothomealone/contracts";
import { ItemLink, type ItemLinkLabels } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

/**
 * The link as it may be shown: an available link whose path is not a path of this app (the
 * server checks it too) is shown as not available, never as a link.
 */
function checked(link: ResolvedLink): ResolvedLink {
  if (link.state === "available" && !isAppPath(link.path)) {
    return { state: "not-available", module: link.module };
  }
  return link;
}

/** The module's name in the member's language, the key itself when it has none. */
function moduleName(t: TFunction, link: ResolvedLink): string {
  return t(`${link.module}:name`, { defaultValue: link.module });
}

function itemLinkLabels(t: TFunction): ItemLinkLabels {
  return {
    switchedOff: (name) => t("modules.switchedOff.title", { module: name }),
    notAvailable: t("modules.notAvailable.title"),
    untitled: t("links.untitled"),
  };
}

/**
 * A link to another module's item as a chip: a router link while the member may open it, plain
 * text saying why not otherwise.
 */
export function ModuleLink({ link }: { readonly link: ResolvedLink }) {
  const { t } = useTranslation();
  const shown = checked(link);
  return (
    <ItemLink
      state={shown.state}
      {...(shown.state === "available" ? { title: shown.title, href: shown.path } : {})}
      moduleName={moduleName(t, shown)}
      labels={itemLinkLabels(t)}
      renderLink={({ href, children, className }) => (
        <Link to={href} className={className}>
          {children}
        </Link>
      )}
    />
  );
}

/**
 * The link's one-line text, for a reply quote or a pin bar: the item's title ("Untitled" when it
 * has none), or why it can't be opened. Never a title the member may not see.
 */
export function useModuleLinkLabel(link: ResolvedLink): string {
  const { t } = useTranslation();
  const shown = checked(link);
  const labels = itemLinkLabels(t);
  if (shown.state === "available") return shown.title.trim() === "" ? labels.untitled : shown.title;
  if (shown.state === "switched-off") return labels.switchedOff(moduleName(t, shown));
  return labels.notAvailable;
}
