import { problemTypes, type SsoLink } from "@nothomealone/contracts";
import { Alert, Button, Dialog, useToast } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMemberSsoLinks, useUnlinkMemberSso } from "../../api/sso.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { LinkDetails } from "../../shell/sso-link-details.tsx";
import { actionError, MemberCard } from "./member-section-parts.tsx";
import type { MemberSectionProps } from "./member-sections.tsx";

/**
 * The managed member's linked sign-ins with SSO providers, to unlink one, such as a lost account's.
 * Their last way of signing in stays; the member links their own on Account › Sign-in methods.
 */
export function SsoLinksSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const links = useMemberSsoLinks(member.id);
  const unlink = useUnlinkMemberSso(member.id);
  const [unlinking, setUnlinking] = useState<SsoLink | undefined>(undefined);
  const format = useFormatMoment();
  const { displayName } = member;

  function close() {
    setUnlinking(undefined);
  }

  const error =
    unlink.error === null
      ? undefined
      : problemTypeOf(unlink.error) === problemTypes.lastSignInMethod
        ? t("member.ssoLinks.onlyMethod", { displayName })
        : actionError(unlink.error, t);

  return (
    <MemberCard
      title={t("member.ssoLinks.title")}
      subtitle={t("member.ssoLinks.intro", { displayName })}
    >
      {links.isError ? (
        <p className="m-0 px-4 py-4 type-body text-muted-foreground">
          {t("member.ssoLinks.loadFailed")}
        </p>
      ) : null}
      {links.isSuccess && links.data.links.length === 0 ? (
        <p className="m-0 px-4 py-4 type-body text-muted-foreground">
          {t("member.ssoLinks.none", { displayName })}
        </p>
      ) : null}
      {links.isSuccess && links.data.links.length > 0 ? (
        <ul aria-label={t("member.ssoLinks.title")} className="m-0 flex list-none flex-col p-0">
          {links.data.links.map((link) => (
            <li
              key={link.id}
              className="flex min-w-0 flex-wrap items-center gap-3 border-b border-solid border-border px-4 py-4 last:border-b-0"
            >
              <LinkDetails link={link} format={format} />
              <Button
                variant="danger-ghost"
                aria-label={t("signInMethods.linked.unlinkNamed", { name: link.providerName })}
                onClick={() => {
                  unlink.reset();
                  setUnlinking(link);
                }}
              >
                {t("signInMethods.linked.unlink")}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {error === undefined ? null : (
        <div className="px-4 pb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <Dialog
        open={unlinking !== undefined}
        tone="danger"
        title={t("member.ssoLinks.confirmTitle", {
          name: unlinking?.providerName ?? "",
          displayName,
        })}
        description={t("member.ssoLinks.confirmBody", { displayName })}
        closeLabel={t("members.confirm.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("members.confirm.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={unlink.isPending}
              onClick={() => {
                if (unlinking === undefined) return;
                unlink.mutate(unlinking.id, {
                  onSuccess: () => {
                    toast.show({
                      tone: "success",
                      title: t("member.ssoLinks.done", {
                        name: unlinking.providerName,
                        displayName,
                      }),
                    });
                  },
                  onSettled: close,
                });
              }}
            >
              {t("signInMethods.linked.unlink")}
            </Button>
          </>
        }
      />
    </MemberCard>
  );
}
