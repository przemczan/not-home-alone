import { problemTypes, type SignInMethods, type SsoLink } from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog, Icon, useToast } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../../api/session.ts";
import { useEnabledSsoProviders, useStartOwnSsoLink, useUnlinkOwnSso } from "../../../api/sso.ts";
import { problemTypeOf } from "../../../shell/errors.ts";
import { RouterButtonLink } from "../../../shell/router-button-link.tsx";
import { useSsoCallbackError } from "../../../shell/sso-callback-error.ts";
import { LinkDetails } from "../../../shell/sso-link-details.tsx";
import { momentFormatter, writeErrorOf } from "./write-error.ts";

/**
 * The member's linked sign-ins with SSO providers: link one with an enabled provider, which goes to
 * the provider and comes back here, or unlink one while they have another way of signing in.
 */
export function LinkedSignInsSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const headingId = useId();
  const onlyMethodId = useId();
  const providers = useEnabledSsoProviders();
  const startLink = useStartOwnSsoLink();
  const unlink = useUnlinkOwnSso();
  const callbackError = useSsoCallbackError(["already-linked", "sso-failed"]);
  const [unlinking, setUnlinking] = useState<SsoLink | undefined>(undefined);
  const links = methods.methods.flatMap((method) => (method.kind === "sso" ? [method.link] : []));
  const linkable = (providers.data?.providers ?? []).filter(
    (provider) => !links.some((link) => link.providerId === provider.id),
  );
  // Its last way of signing in can't go; the server says so too.
  const onlyMethod = methods.methods.length === 1;

  function closeUnlink() {
    setUnlinking(undefined);
  }

  const error =
    startLink.error !== null
      ? writeErrorOf(startLink.error, t)
      : unlink.error !== null
        ? problemTypeOf(unlink.error) === problemTypes.lastSignInMethod
          ? t("signInMethods.linked.onlyMethod")
          : writeErrorOf(unlink.error, t)
        : callbackError !== undefined && startLink.isIdle && unlink.isIdle
          ? t(`signInMethods.linked.${callbackError}`)
          : undefined;
  // Leaving for the provider: its button spins until the page goes.
  const leavingFor = startLink.isPending || startLink.isSuccess ? startLink.variables : undefined;

  // No provider to link and nothing linked: say where providers come from rather than hide.
  const noProvider = providers.isSuccess && links.length === 0 && linkable.length === 0;
  return (
    <Card title={t("signInMethods.linked.title")} subtitle={t("signInMethods.linked.description")}>
      <div className="flex min-w-0 flex-col gap-4">
        {noProvider ? (
          <NoProviderHint />
        ) : (
          <p className="m-0 type-body break-words text-muted-foreground">
            {links.length === 0 ? t("signInMethods.linked.none") : t("signInMethods.linked.body")}
          </p>
        )}
        {links.length === 0 ? null : (
          <>
            <p id={headingId} className="sr-only">
              {t("signInMethods.linked.title")}
            </p>
            <ul
              aria-labelledby={headingId}
              className="m-0 flex list-none flex-col rounded-lg border border-solid border-border p-0"
            >
              {links.map((link) => (
                <LinkRow
                  key={link.id}
                  link={link}
                  disabled={onlyMethod}
                  describedBy={onlyMethod ? onlyMethodId : undefined}
                  onUnlink={() => {
                    startLink.reset();
                    unlink.reset();
                    setUnlinking(link);
                  }}
                />
              ))}
            </ul>
            {onlyMethod ? (
              <p id={onlyMethodId} className="m-0 type-body-sm break-words text-subtle-foreground">
                {t("signInMethods.linked.onlyMethod")}
              </p>
            ) : null}
          </>
        )}
        {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
        {linkable.length === 0 ? null : (
          <div className="flex flex-wrap gap-2">
            {linkable.map((provider) => (
              <Button
                key={provider.id}
                variant="secondary"
                iconLeft={<Icon name="plus" size={14} />}
                loading={leavingFor === provider.id}
                disabled={leavingFor !== undefined && leavingFor !== provider.id}
                onClick={() => {
                  unlink.reset();
                  startLink.mutate(provider.id);
                }}
              >
                {t("signInMethods.linked.link", { name: provider.name })}
              </Button>
            ))}
          </div>
        )}
      </div>
      <Dialog
        open={unlinking !== undefined}
        tone="danger"
        title={t("signInMethods.linked.unlinkDialog.title", {
          name: unlinking?.providerName ?? "",
        })}
        description={t("signInMethods.linked.unlinkDialog.body")}
        closeLabel={t("signInMethods.close")}
        onClose={closeUnlink}
        actions={
          <>
            <Button variant="secondary" onClick={closeUnlink}>
              {t("signInMethods.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={unlink.isPending}
              onClick={() => {
                if (unlinking === undefined) return;
                unlink.mutate(unlinking.id, {
                  onSuccess: () => {
                    toast.show({ tone: "success", title: t("signInMethods.linked.unlinked") });
                  },
                  onSettled: closeUnlink,
                });
              }}
            >
              {t("signInMethods.linked.unlink")}
            </Button>
          </>
        }
      />
    </Card>
  );
}

/**
 * Where providers come from, while the family has none enabled: an admin is led to Settings ›
 * Sign-in to set one up; anyone else is told to ask an admin.
 */
function NoProviderHint() {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const isAdmin = session.data?.signedIn === true && session.data.member.isAdmin;
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-md border border-dashed border-border-strong p-4 md:flex-row md:items-center md:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <span className="grid size-10 flex-none place-items-center rounded-md bg-secondary text-muted-foreground">
          <Icon name="globe" size={16} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="m-0 type-body font-medium break-words text-foreground">
            {t("signInMethods.linked.noProvider.title")}
          </p>
          <p className="m-0 max-w-110 type-body-sm break-words text-muted-foreground">
            {isAdmin
              ? t("signInMethods.linked.noProvider.admin")
              : t("signInMethods.linked.noProvider.member")}
          </p>
        </div>
      </div>
      {isAdmin ? (
        <RouterButtonLink
          to="/settings/sign-in"
          variant="secondary"
          iconRight={<Icon name="arrow-right" size={14} />}
          className="self-start md:self-center"
        >
          {t("signInMethods.linked.noProvider.adminAction")}
        </RouterButtonLink>
      ) : null}
    </div>
  );
}

interface LinkRowProps {
  readonly link: SsoLink;
  readonly disabled: boolean;
  /** The id of what says why it can't be unlinked, if anything does. */
  readonly describedBy: string | undefined;
  readonly onUnlink: () => void;
}

function LinkRow({ link, disabled, describedBy, onUnlink }: LinkRowProps) {
  const { t, i18n } = useTranslation("accounts");
  return (
    <li className="flex min-h-row min-w-0 flex-wrap items-center gap-3 border-b border-solid border-border px-4 py-2 last:border-b-0">
      <LinkDetails link={link} format={momentFormatter(i18n.language)} />
      <Button
        variant="danger-ghost"
        disabled={disabled}
        aria-describedby={describedBy}
        aria-label={t("signInMethods.linked.unlinkNamed", { name: link.providerName })}
        onClick={onUnlink}
      >
        {t("signInMethods.linked.unlink")}
      </Button>
    </li>
  );
}
