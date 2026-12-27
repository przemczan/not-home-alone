import {
  appSignInCodeChallengeMethodSchema,
  appSignInCodeChallengeSchema,
  assistantSignInRoutes,
  problemTypes,
  shownMemberColour,
  type AssistantSignInRefusal,
  type SignedInMember,
} from "@nothomealone/contracts";
import { Alert, Avatar, Button, ErrorState, LoadingState } from "@nothomealone/design-system";
import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { appNavigation } from "../../api/app-sign-in.ts";
import {
  useAllowAssistantSignIn,
  useAssistantSignIn,
  type AssistantCodeChallenge,
  type AssistantReach,
  type AssistantSignInRequest,
} from "../../api/assistants.ts";
import { useSession } from "../../api/session.ts";
import {
  AssistantReachFields,
  startingReach,
} from "../../shell/connections/assistant-reach-fields.tsx";
import { useAssistantRefusalWords } from "../../shell/connections/assistant-refusal.ts";
import { ConnectionTile } from "../../shell/connections/connection-parts.tsx";
import { useModuleName } from "../../shell/connections/connection-words.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { FactList } from "../../shell/fact-list.tsx";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { searchText } from "../../shell/search-text.ts";
import { SignedOutActions, SignedOutCard, SignedOutForm } from "../../shell/signed-out-card.tsx";
import type { WebSurface } from "../../shell/surfaces.ts";
import { useSignOutAsked } from "../../shell/use-sign-out-asked.tsx";

const searchKeys = [
  "client_id",
  "redirect_uri",
  "state",
  "resource",
  "code_challenge",
  "code_challenge_method",
] as const;

/** The assistant's request, as it opened `/connect-assistant` (OAuth's names, RFC 6749 and 7636). */
export type ConnectAssistantSearch = Partial<Record<(typeof searchKeys)[number], string>>;

/** Keeps the assistant's values as the text it sent, as it checks its state when it gets it back. */
export function validateConnectAssistantSearch(
  search: Record<string, unknown>,
): ConnectAssistantSearch {
  return searchText(search, searchKeys);
}

interface ConnectRequest {
  readonly request: AssistantSignInRequest;
  readonly codeChallenge: AssistantCodeChallenge;
}

/** The request as the server takes it, or undefined when a value is missing or wrong. */
function requestOf(search: ConnectAssistantSearch): ConnectRequest | undefined {
  const request = assistantSignInRoutes.readAssistantSignIn.request.query.safeParse({
    clientId: search.client_id,
    redirectUri: search.redirect_uri,
    ...(search.state === undefined ? {} : { state: search.state }),
    ...(search.resource === undefined ? {} : { resource: search.resource }),
  });
  const codeChallenge = appSignInCodeChallengeSchema.safeParse(search.code_challenge);
  const method = appSignInCodeChallengeMethodSchema.safeParse(search.code_challenge_method);
  if (!request.success || !codeChallenge.success || !method.success) return undefined;
  return {
    request: request.data,
    codeChallenge: { codeChallenge: codeChallenge.data, codeChallengeMethod: method.data },
  };
}

/**
 * Letting an assistant act as the member (docs/integrations/assistants.md#connecting): the
 * assistant opens this page in the browser, the guard has the member sign in first, and here they
 * see who asks, tick what it may use and allow it. The server checks the request; one it can't
 * trust never sends the member back.
 */
export function ConnectAssistantPage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const session = useSession();
  const search = useSearch({ from: "/connect-assistant" });
  // Signed out, the guard leads to sign-in instead.
  if (session.data?.signedIn !== true) return null;
  const asked = requestOf(search);
  if (asked === undefined) return <InvalidLink />;
  return <CheckedRequest member={session.data.member} asked={asked} surfaces={surfaces} />;
}

interface CheckedRequestProps {
  readonly member: SignedInMember;
  readonly asked: ConnectRequest;
  readonly surfaces: readonly WebSurface[];
}

function CheckedRequest({ member, asked, surfaces }: CheckedRequestProps) {
  const { t } = useTranslation("accounts");
  const checked = useAssistantSignIn(asked.request);

  if (problemTypeOf(checked.error) === problemTypes.assistantSignInInvalid) return <InvalidLink />;
  if (checked.data === undefined) {
    return (
      <SignedOutCard wide title={t("connectAssistant.loading")}>
        {checked.isError ? (
          <ErrorState
            title={t("connectAssistant.loadFailed")}
            retryLabel={t("states.tryAgain")}
            retrying={checked.isFetching}
            onRetry={() => void checked.refetch()}
          />
        ) : (
          <LoadingState
            label={t("connectAssistant.loading")}
            rows={3}
            slowMessage={t("states.slow")}
          />
        )}
      </SignedOutCard>
    );
  }
  const { refusal, ...app } = checked.data;
  return refusal === null ? (
    <AllowAssistant member={member} asked={asked} app={app} surfaces={surfaces} />
  ) : (
    <Refused member={member} refusal={refusal} app={app} />
  );
}

/** What the server says of the app that asks. */
type AskingApp = Omit<NonNullable<ReturnType<typeof useAssistantSignIn>["data"]>, "refusal">;

function AllowAssistant({
  member,
  asked,
  app,
  surfaces,
}: CheckedRequestProps & { readonly app: AskingApp }) {
  const { t } = useTranslation("accounts");
  const moduleName = useModuleName(surfaces);
  const allow = useAllowAssistantSignIn();
  const [chosen, setChosen] = useState<AssistantReach>();
  const reach = chosen ?? startingReach(app.modules);
  // A module may go off offer while the page is open.
  const modules = reach.modules.filter((module) => app.modules.includes(module));
  const nothingTicked = modules.length === 0;
  // Leaving for the assistant: Allow spins until the page goes.
  const leaving = allow.isPending || allow.isSuccess;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (nothingTicked) return;
    allow.mutate({
      ...asked,
      reach: {
        modules,
        outsideCalendars: reach.outsideCalendars && modules.includes("calendar"),
      },
    });
  }

  function failure(error: Error): string {
    switch (problemTypeOf(error)) {
      case problemTypes.assistantModuleNotOffered:
        return t("assistants.notOffered");
      case problemTypes.recentSignInRequired:
        return t("connectAssistant.confirmNeeded");
      default: {
        const key = commonErrorKey(error);
        return key === "errors.generic" ? t("connectAssistant.failed") : t(key, { ns: "common" });
      }
    }
  }

  return (
    <SignedOutCard wide title={t("connectAssistant.title", { name: app.appName })}>
      <SignedInAs member={member} />
      <WayBack app={app} />
      {app.onThisComputer ? (
        <Alert tone="warning" live={false} title={t("connectAssistant.startedHere")}>
          {t("connectAssistant.startedHereBody")}
        </Alert>
      ) : null}
      <SignedOutForm busy={leaving} onSubmit={submit}>
        <AssistantReachFields
          offered={app.modules}
          reach={{ ...reach, modules }}
          moduleName={moduleName}
          onChange={setChosen}
        />
        <FactList
          facts={[
            {
              icon: "user",
              title: t("connectAssistant.actsAsYou"),
              text: t("connectAssistant.actsAsYouBody"),
            },
            {
              icon: "globe",
              title: t("connectAssistant.goesToMaker"),
              text: t("connectAssistant.goesToMakerBody"),
            },
          ]}
        />
        {nothingTicked ? (
          <p role="status" className="m-0 type-body-sm text-muted-foreground md:text-right">
            {t("assistants.tickOne")}
          </p>
        ) : null}
        <SignedOutActions
          error={allow.error === null ? undefined : failure(allow.error)}
          secondary={
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                appNavigation.assign(app.cancelTo);
              }}
            >
              {t("connectAssistant.cancel")}
            </Button>
          }
          primary={
            <Button type="submit" size="lg" loading={leaving} disabled={nothingTicked}>
              {t("connectAssistant.allow")}
            </Button>
          }
        />
      </SignedOutForm>
    </SignedOutCard>
  );
}

/** Whose account it would act in, and the way to another one, which comes back here. */
function SignedInAs({ member }: { readonly member: SignedInMember }) {
  const { t } = useTranslation("accounts");
  const here = useLocation({ select: ({ href }) => href });
  const { signOut, isPending, confirmation } = useSignOutAsked(here);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 type-body text-foreground">
      <span className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className="grid flex-none">
          <Avatar
            name={member.displayName}
            color={shownMemberColour(member)}
            {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
          />
        </span>
        <span className="min-w-0 wrap-anywhere">
          {t("connectAssistant.signedInAs")} <strong>{member.displayName}</strong>
        </span>
      </span>
      <Button variant="ghost" loading={isPending} onClick={signOut}>
        {t("connectAssistant.notYou")}
      </Button>
      {confirmation}
    </div>
  );
}

/** Where Allow leads: the one thing about the app the server checked, as it names itself. */
function WayBack({ app: { appName, returnHost, onThisComputer } }: { readonly app: AskingApp }) {
  const { t } = useTranslation("accounts");
  return (
    <div className="flex min-w-0 items-start gap-3.5 rounded-lg border border-solid border-border px-4 py-3">
      <ConnectionTile icon={onThisComputer ? "laptop" : "globe"} />
      <p className="m-0 flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-caption text-subtle-foreground">
          {t("connectAssistant.sendsBackTo")}
        </span>
        <strong className="type-card-title wrap-anywhere text-foreground">
          {onThisComputer ? t("connectAssistant.thisComputer") : returnHost}
        </strong>
        <span className="type-body-sm wrap-anywhere text-muted-foreground">
          {t(onThisComputer ? "connectAssistant.namedItselfHere" : "connectAssistant.namedItself", {
            name: appName,
          })}
        </span>
      </p>
    </div>
  );
}

/** Nothing to allow: why, who can change it, and the way back to the assistant. */
function Refused({
  member,
  refusal,
  app,
}: {
  readonly member: SignedInMember;
  readonly refusal: AssistantSignInRefusal;
  readonly app: AskingApp;
}) {
  const { t } = useTranslation("accounts");
  const { title, body, canChange } = useAssistantRefusalWords(member)(refusal);
  const back = (
    <Button
      variant="secondary"
      size="lg"
      onClick={() => {
        appNavigation.assign(app.cancelTo);
      }}
    >
      {app.onThisComputer
        ? t("connectAssistant.backToApp")
        : t("connectAssistant.backTo", { host: app.returnHost })}
    </Button>
  );
  return (
    <SignedOutCard
      wide
      title={title}
      description={refusal === "child" ? body : `${body} ${t("connectAssistant.startAgain")}`}
    >
      <SignedInAs member={member} />
      {canChange ? (
        <SignedOutActions
          secondary={back}
          primary={
            <RouterButtonLink to="/settings/integrations" size="lg">
              {t("assistants.openSettings")}
            </RouterButtonLink>
          }
        />
      ) : (
        <SignedOutActions primary={back} />
      )}
    </SignedOutCard>
  );
}

/** The request can't be trusted, so there is no way back to the assistant from here. */
function InvalidLink() {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  return (
    <SignedOutCard
      title={t("connectAssistant.invalid.title")}
      description={t("connectAssistant.invalid.body")}
    >
      <SignedOutActions
        primary={
          <Button
            size="lg"
            onClick={() => {
              void navigate({ to: "/", replace: true });
            }}
          >
            {t("connectAssistant.invalid.home")}
          </Button>
        }
      />
    </SignedOutCard>
  );
}
