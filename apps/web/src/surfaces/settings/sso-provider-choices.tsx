import { ssoProviderKinds, type SsoProviderKind } from "@nothomealone/contracts";
import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { SsoProviderLogo } from "./sso-provider-logo.tsx";

/**
 * What the providers' card shows with none yet: why it's empty, then the three kinds, each a link
 * to `?add=<kind>`, which opens the add dialog with that kind chosen. Being links, they open in a
 * new tab too. Three columns from 768px, rows below.
 */
export function SsoProviderChoices() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="grid size-10 place-items-center rounded-md border border-solid border-border bg-muted text-subtle-foreground">
          <Icon name="log-in" size={20} />
        </span>
        <p className="m-0 type-card-title text-foreground">{t("settings.sso.empty.title")}</p>
        <p className="m-0 max-w-90 type-body-sm text-subtle-foreground">
          {t("settings.sso.empty.body")}
        </p>
      </div>
      <ul
        aria-label={t("settings.sso.choose.label")}
        className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-3 md:gap-3"
      >
        {ssoProviderKinds.map((kind) => (
          <li key={kind}>
            <KindChoice kind={kind} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One kind's card: its logo, name and one line, then "Set up" with an arrow. */
function KindChoice({ kind }: { readonly kind: SsoProviderKind }) {
  const { t } = useTranslation();
  const hintId = useId();
  const name = t(`settings.sso.kinds.${kind}`);
  return (
    <Link
      to="/settings/sign-in"
      search={{ add: kind }}
      aria-label={t("settings.sso.choose.setUpNamed", { kind: name })}
      aria-describedby={hintId}
      className="group flex h-full min-w-0 items-center gap-3 rounded-md border border-solid border-border-strong bg-card py-3 pr-2 pl-3 text-foreground no-underline transition duration-fast ease-out hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-99 md:flex-col md:items-start md:p-4"
    >
      <SsoProviderLogo kind={kind} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:gap-2">
        <span className="type-body font-semibold">{name}</span>
        <span id={hintId} className="type-body-sm text-muted-foreground">
          {t(`settings.sso.choose.${kind}`)}
        </span>
      </span>
      <span className="inline-flex size-8 flex-none items-center justify-center gap-1.5 type-label text-subtle-foreground md:size-auto md:justify-start md:text-foreground">
        <span className="max-md:hidden">{t("settings.sso.choose.setUp")}</span>
        <Icon
          name="arrow-right"
          size={16}
          className="transition-transform duration-fast ease-out group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}
