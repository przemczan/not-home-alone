import { Icon } from "@nothomealone/design-system";
import { RouterIconButtonLink } from "./router-button-link.tsx";

/**
 * A way back for PageHeader's `back`: a 44px icon-only link with an arrow, named (and titled) by
 * where it leads, such as "All notes".
 */
export function BackLink({ to, label }: { readonly to: string; readonly label: string }) {
  return <RouterIconButtonLink to={to} label={label} icon={<Icon name="arrow-left" size={20} />} />;
}
