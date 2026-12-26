import { Icon, type IconName } from "@nothomealone/design-system";

export interface Fact {
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
}

/** Short facts to know before going on: an icon, what it is, and a line about it. */
export function FactList({ facts }: { readonly facts: readonly Fact[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {facts.map(({ icon, title, text }) => (
        <li key={title} className="flex min-w-0 items-start gap-2.5">
          <Icon name={icon} size={16} className="mt-0.5 flex-none text-subtle-foreground" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="type-label text-foreground">{title}</span>
            <span className="type-body-sm text-muted-foreground">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
