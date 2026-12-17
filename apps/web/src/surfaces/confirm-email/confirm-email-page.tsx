import { emailConfirmationRefusals, problemTypes } from "@nothomealone/contracts";
import { Button } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import { useConfirmEmail } from "../../api/profile.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { SignedOutActions, SignedOutCard } from "../../shell/signed-out-card.tsx";

/**
 * The end of an email confirmation link (docs/accounts-and-access/decisions/0027-confirmed-email.md),
 * signed in or not: the token comes off the address, goes to the server once, and the page says
 * whether the email is confirmed, or why the link didn't work. It leads to Account › Profile when
 * signed in, where a new link is sent, and to sign-in when not.
 */
export function ConfirmEmailPage() {
  const { t } = useTranslation("accounts");
  const token = useTokenFromAddress();
  if (token === undefined) {
    return (
      <Outcome title={t("confirmEmail.noLink.title")} description={t("confirmEmail.noLink.body")} />
    );
  }
  // Keyed by the token, so another link starts afresh.
  return <Confirming key={token} token={token} />;
}

function Confirming({ token }: { readonly token: string }) {
  const { t } = useTranslation("accounts");
  const confirmation = useConfirmEmail(token);

  if (confirmation.isPending) {
    return (
      <SignedOutCard title={t("confirmEmail.title")}>
        <p role="status" className="m-0 type-body text-muted-foreground">
          {t("confirmEmail.checking")}
        </p>
      </SignedOutCard>
    );
  }
  if (confirmation.isSuccess) {
    return (
      <Outcome title={t("confirmEmail.done.title")} description={t("confirmEmail.done.body")} />
    );
  }
  const { error } = confirmation;
  switch (problemTypeOf(error)) {
    case problemTypes.emailConfirmationInvalid: {
      const reasons: readonly string[] =
        error instanceof ApiProblem ? (error.problem.reasons ?? []) : [];
      const refusal =
        emailConfirmationRefusals.find((reason) => reasons.includes(reason)) ?? "unknown";
      return (
        <Outcome
          title={t(`confirmEmail.${refusal}.title`)}
          description={t(`confirmEmail.${refusal}.body`)}
        />
      );
    }
    case problemTypes.emailTaken:
      return (
        <Outcome title={t("confirmEmail.taken.title")} description={t("confirmEmail.taken.body")} />
      );
    default:
      // Not the link's fault: the same token may work once more.
      return (
        <Outcome
          title={
            problemTypeOf(error) === problemTypes.rateLimited
              ? t("confirmEmail.rateLimited.title")
              : t("confirmEmail.failed.title")
          }
          description={
            problemTypeOf(error) === problemTypes.rateLimited
              ? t("confirmEmail.rateLimited.body")
              : t(commonErrorKey(error), { ns: "common" })
          }
          retrying={confirmation.isFetching}
          onRetry={() => {
            void confirmation.refetch();
          }}
        />
      );
  }
}

interface OutcomeProps {
  readonly title: string;
  readonly description: string;
  /** Try again, for a failure that wasn't the link's. */
  readonly onRetry?: (() => void) | undefined;
  readonly retrying?: boolean | undefined;
}

/** What came of the link, and the way on: the profile when signed in, sign-in when not. */
function Outcome({ title, description, onRetry, retrying = false }: OutcomeProps) {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const signedIn = session.data?.signedIn === true;
  const onward = signedIn ? (
    <RouterButtonLink
      to="/account/profile"
      size="lg"
      variant={onRetry === undefined ? "primary" : "secondary"}
    >
      {t("confirmEmail.toProfile")}
    </RouterButtonLink>
  ) : (
    <RouterButtonLink
      to="/sign-in"
      size="lg"
      variant={onRetry === undefined ? "primary" : "secondary"}
    >
      {t("confirmEmail.signIn")}
    </RouterButtonLink>
  );
  return (
    <SignedOutCard title={title} description={description}>
      {onRetry === undefined ? (
        <SignedOutActions primary={onward} />
      ) : (
        <SignedOutActions
          secondary={onward}
          primary={
            <Button size="lg" loading={retrying} onClick={onRetry}>
              {t("confirmEmail.tryAgain")}
            </Button>
          }
        />
      )}
    </SignedOutCard>
  );
}
