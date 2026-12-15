import {
  appSignInRedirectUris,
  issueAppSignInCodeSchema,
  problemTypes,
  type IssueAppSignInCode,
} from "@nothomealone/contracts";
import { Button } from "@nothomealone/design-system";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { appNavigation, useIssueAppSignInCode } from "../../api/app-sign-in.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { SignedOutActions, SignedOutCard, SignedOutForm } from "../../shell/signed-out-card.tsx";

/** The native app's request, as it opened `/app-sign-in` (OAuth's names, RFC 6749 and 7636). */
export interface AppSignInSearch {
  readonly redirect_uri?: string;
  readonly code_challenge?: string;
  readonly code_challenge_method?: string;
  readonly state?: string;
}

const searchKeys = ["redirect_uri", "code_challenge", "code_challenge_method", "state"] as const;

/**
 * Keeps the app's values as text. The router reads a value that looks like JSON as JSON, so a state
 * of `123` comes as a number: it is the same text again. Anything else counts as missing, and the
 * page says the link doesn't work.
 */
export function validateAppSignInSearch(search: Record<string, unknown>): AppSignInSearch {
  const valid: Record<string, string> = {};
  for (const key of searchKeys) {
    const value = search[key];
    if (typeof value === "string") valid[key] = value;
    else if (typeof value === "number" || typeof value === "boolean") valid[key] = String(value);
  }
  return valid;
}

/** The app's request as the server takes it, or undefined when a value is missing or wrong. */
function requestOf(search: AppSignInSearch): IssueAppSignInCode | undefined {
  if (search.redirect_uri === undefined || search.redirect_uri === "") return undefined;
  const parsed = issueAppSignInCodeSchema.safeParse({
    redirectUri: search.redirect_uri,
    codeChallenge: search.code_challenge,
    codeChallengeMethod: search.code_challenge_method,
    state: search.state,
  });
  return parsed.success ? parsed.data : undefined;
}

/**
 * The app's link to go back to when the member cancels, with `error=access_denied` and its state
 * (RFC 6749 §4.1.2.1); only a link the server allows, matched exactly, else none.
 */
function deniedLink(search: AppSignInSearch): string | undefined {
  const { redirect_uri: redirectUri, state } = search;
  if (redirectUri === undefined || !appSignInRedirectUris.includes(redirectUri)) return undefined;
  const url = new URL(redirectUri);
  url.searchParams.set("error", "access_denied");
  if (state !== undefined) url.searchParams.set("state", state);
  return url.href;
}

/**
 * Signing in the native app (accounts-and-access decision 0016): the app opens this page in the
 * system browser, the guard has the member sign in first, and here they confirm. Continue has the
 * server issue a one-time code and send the browser to the app's link with it; the server alone
 * decides which links it sends a code to.
 */
export function AppSignInPage() {
  const session = useSession();
  const search = useSearch({ from: "/app-sign-in" });
  // Signed out, the guard leads to sign-in instead.
  if (session.data?.signedIn !== true) return null;
  const request = requestOf(search);
  if (request === undefined) return <InvalidLink />;
  return (
    <ConfirmAppSignIn
      displayName={session.data.member.displayName}
      request={request}
      search={search}
    />
  );
}

interface ConfirmAppSignInProps {
  readonly displayName: string;
  readonly request: IssueAppSignInCode;
  readonly search: AppSignInSearch;
}

function ConfirmAppSignIn({ displayName, request, search }: ConfirmAppSignInProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const issue = useIssueAppSignInCode();
  const refused = problemTypeOf(issue.error) === problemTypes.appSignInRedirectInvalid;
  // Leaving for the app: Continue spins until the page goes.
  const leaving = issue.isPending || issue.isSuccess;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    issue.mutate(request);
  }

  function cancel() {
    const denied = deniedLink(search);
    if (denied === undefined) void navigate({ to: "/", replace: true });
    else appNavigation.assign(denied);
  }

  const error =
    issue.error === null
      ? undefined
      : refused
        ? t("appSignIn.linkNotAllowed")
        : t(commonErrorKey(issue.error), { ns: "common" });

  return (
    <SignedOutCard
      title={t("appSignIn.title", { name: displayName })}
      description={t("appSignIn.intro")}
    >
      <SignedOutForm busy={leaving} onSubmit={submit}>
        <SignedOutActions
          error={error}
          secondary={
            <Button variant="secondary" size="lg" onClick={cancel}>
              {t("appSignIn.cancel")}
            </Button>
          }
          primary={
            <Button type="submit" size="lg" loading={leaving} disabled={refused}>
              {t("appSignIn.continue")}
            </Button>
          }
        />
      </SignedOutForm>
    </SignedOutCard>
  );
}

/** The app's link is missing a value, or has a wrong one: nothing to confirm. */
function InvalidLink() {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  return (
    <SignedOutCard title={t("appSignIn.invalid.title")} description={t("appSignIn.invalid.body")}>
      <SignedOutActions
        primary={
          <Button
            size="lg"
            onClick={() => {
              void navigate({ to: "/", replace: true });
            }}
          >
            {t("appSignIn.invalid.home")}
          </Button>
        }
      />
    </SignedOutCard>
  );
}
