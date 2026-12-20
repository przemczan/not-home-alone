import type { Readable } from "node:stream";
import { ssoRoutes, type SsoProvider as SsoProviderBody } from "@nothomealone/contracts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type {
  CompleteSsoFlow,
  ReceiveSsoFormPost,
  SsoPostedAnswer,
  StartedSsoFlow,
  StartSsoFlow,
} from "../../application/sso-flows.ts";
import type { ListMemberSsoLinks, UnlinkSso } from "../../application/sso-links.ts";
import type {
  ListEnabledSsoProviders,
  SsoProviderSettingsService,
  SsoProviderView,
} from "../../application/sso-providers.ts";
import { microsoftAccountsOf, ssoCallbackPath } from "../../domain/sso.ts";
import { signedInCaller, ssoLinkBody } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** Signing in with SSO providers, linking them, and an admin's providers (0002). */
export interface SsoServices {
  readonly ssoProviderSettings: SsoProviderSettingsService;
  readonly listEnabledSsoProviders: ListEnabledSsoProviders;
  readonly startSsoFlow: StartSsoFlow;
  readonly completeSsoFlow: CompleteSsoFlow;
  readonly receiveSsoFormPost: ReceiveSsoFormPost;
  readonly listMemberSsoLinks: ListMemberSsoLinks;
  readonly unlinkSso: UnlinkSso;
}

export interface SsoHandlerTools {
  /** Counts a use of an invitation against the per-address limit it shares with set-up links. */
  readonly usingSetupLink: (context: RequestContext) => void;
}

/** The SSO routes. */
export function createSsoHandlers(services: SsoServices, tools: SsoHandlerTools): RouteHandlers {
  return {
    ...handle(ssoRoutes.listEnabledSsoProviders, (_input, context) => {
      const enabled = services.listEnabledSsoProviders.execute(context.familyId);
      return {
        status: 200,
        body: {
          providers: enabled.providers.map((provider) => ({
            id: provider.id,
            kind: provider.kind,
            name: provider.name,
          })),
          googleAccountSignIn: enabled.googleAccountSignIn,
        },
      };
    }),

    ...handle(ssoRoutes.startSsoSignIn, ({ params, body }, context) =>
      answeringProblems(async () =>
        started(
          context,
          await services.startSsoFlow.signIn(
            context.familyId,
            params.providerId,
            { sharedDevice: body.sharedDevice, returnTo: body.returnTo },
            auditOriginOf(context),
          ),
        ),
      ),
    ),

    ...handle(ssoRoutes.startSsoJoin, ({ body }, context) =>
      answeringProblems(async () => {
        // Joining counts against the per-address limit, as accepting an invitation does.
        tools.usingSetupLink(context);
        return started(context, await services.startSsoFlow.join(context.familyId, body));
      }),
    ),

    ...handle(ssoRoutes.startSsoConfirm, ({ body }, context) =>
      answeringProblems(async () =>
        started(
          context,
          await services.startSsoFlow.confirm(
            signedInCaller(context),
            body.providerId,
            body.returnTo,
          ),
        ),
      ),
    ),

    ...handle(ssoRoutes.startOwnSsoLink, ({ body }, context) =>
      answeringProblems(async () =>
        started(
          context,
          await services.startSsoFlow.link(signedInCaller(context), body.providerId),
        ),
      ),
    ),

    ...handle(ssoRoutes.completeSsoFlow, ({ params, query }, context) =>
      answeringProblems(async () => {
        const outcome = await services.completeSsoFlow.execute(
          context.familyId,
          params.providerId,
          context.ssoFlowCookie.token,
          {
            code: query.code,
            state: query.state,
            iss: query.iss,
            error: query.error,
            posted: query.posted,
          },
          auditOriginOf(context),
        );
        // A flow works once, whatever its outcome.
        context.ssoFlowCookie.clear();
        if (outcome.signedIn !== undefined && outcome.signedIn.token !== null) {
          context.sessionCookie.set(outcome.signedIn.token, outcome.signedIn.cookieMaxAgeSeconds);
        }
        if (outcome.challengeToken !== undefined) {
          context.challengeCookie.set(outcome.challengeToken);
        }
        return { status: 303, headers: { location: outcome.location } };
      }),
    ),

    // Reads no cookie: a provider's page posts it from its own site (0030).
    ...handle(ssoRoutes.receiveSsoFormPost, async ({ params, body }, context) => {
      const answer = await postedAnswerOf(body);
      const reference =
        answer === null
          ? null
          : services.receiveSsoFormPost.execute(context.familyId, params.providerId, answer);
      // Without a reference the callback finds no answer, and fails as an expired flow does.
      const query =
        reference === null ? "" : `?${new URLSearchParams({ posted: reference }).toString()}`;
      return {
        status: 303,
        headers: { location: `${ssoCallbackPath(params.providerId)}${query}` },
      };
    }),

    ...handle(ssoRoutes.unlinkOwnSso, ({ params }, context) =>
      answeringProblems(() => {
        services.unlinkSso.own(signedInCaller(context), params.linkId, auditOriginOf(context));
        return { status: 204 };
      }),
    ),

    ...handle(ssoRoutes.listMemberSsoLinks, ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          links: services.listMemberSsoLinks
            .execute(signedInCaller(context), params.memberId)
            .map(ssoLinkBody),
        },
      })),
    ),

    ...handle(ssoRoutes.unlinkMemberSso, ({ params }, context) =>
      answeringProblems(() => {
        services.unlinkSso.ofMember(
          signedInCaller(context),
          params.memberId,
          params.linkId,
          auditOriginOf(context),
        );
        return { status: 204 };
      }),
    ),

    ...handle(ssoRoutes.getSsoProviderSettings, (_input, context) =>
      answeringProblems(() => {
        const settings = services.ssoProviderSettings.settings(signedInCaller(context));
        return {
          status: 200,
          body: {
            providers: settings.providers.map(ssoProviderBody),
            newProviderId: settings.newProviderId,
            newRedirectUri: settings.newRedirectUri,
          },
        };
      }),
    ),

    ...handle(ssoRoutes.addSsoProvider, ({ body }, context) =>
      answeringProblems(async () => {
        const added = await services.ssoProviderSettings.add(
          signedInCaller(context),
          {
            id: body.id,
            kind: body.kind,
            name: body.name,
            clientId: body.clientId,
            clientSecret: body.clientSecret,
            enabled: body.enabled,
            ...(body.kind === "oidc" ? { issuer: body.issuer } : {}),
            ...(body.kind === "microsoft" ? { microsoftAccounts: body.microsoftAccounts } : {}),
            ...(body.kind === "apple" ? { appleKey: body.appleKey } : {}),
          },
          auditOriginOf(context),
        );
        return { status: 201, body: ssoProviderBody(added) };
      }),
    ),

    ...handle(ssoRoutes.changeSsoProvider, ({ params, body }, context) =>
      answeringProblems(async () => {
        const changed = await services.ssoProviderSettings.change(
          signedInCaller(context),
          params.providerId,
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: ssoProviderBody(changed) };
      }),
    ),

    ...handle(ssoRoutes.removeSsoProvider, ({ params }, context) =>
      answeringProblems(() => {
        services.ssoProviderSettings.remove(
          signedInCaller(context),
          params.providerId,
          auditOriginOf(context),
        );
        return { status: 204 };
      }),
    ),
  };
}

/** Sets the flow's cookie and answers where the browser goes. */
function started(context: RequestContext, flow: StartedSsoFlow) {
  context.ssoFlowCookie.set(flow.flowToken);
  return { status: 200 as const, body: { url: flow.url } };
}

/** A provider as an admin sees it: whether a client secret is stored, never the secret. */
function ssoProviderBody({ provider, linkCount, redirectUri }: SsoProviderView): SsoProviderBody {
  return {
    id: provider.id,
    kind: provider.kind,
    name: provider.name,
    issuer: provider.issuer,
    clientId: provider.clientId,
    clientSecretSet: provider.clientSecretSealed.length > 0,
    enabled: provider.enabled,
    linkCount,
    microsoftAccounts: provider.kind === "microsoft" ? microsoftAccountsOf(provider.issuer) : null,
    appleKey: provider.appleKey,
    redirectUri,
    createdAt: provider.createdAt.toISOString(),
    updatedAt: provider.updatedAt.toISOString(),
  };
}

/** A provider's posted answer is a few fields; one larger than this isn't one. */
const MAX_POSTED_ANSWER_BYTES = 16 * 1024;

/** The form a provider posted, or null when it is too large to be one. */
async function postedAnswerOf(body: Readable): Promise<SsoPostedAnswer | null> {
  const bytes = await bytesWithin(body, MAX_POSTED_ANSWER_BYTES);
  if (bytes === null) return null;
  const form = new URLSearchParams(bytes.toString("utf8"));
  const field = (name: string) => form.get(name) ?? undefined;
  return { code: field("code"), state: field("state"), error: field("error"), user: field("user") };
}

/**
 * The body's bytes, or null once it grows past `limit`: the rest then flows on unread, so the
 * answer still reaches the browser rather than the connection being cut.
 */
function bytesWithin(body: Readable, limit: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer | string) => {
      const bytes = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      size += bytes.byteLength;
      if (size <= limit) {
        chunks.push(bytes);
        return;
      }
      body.off("data", onData);
      body.off("end", onEnd);
      body.resume();
      resolve(null);
    };
    const onEnd = () => {
      resolve(Buffer.concat(chunks));
    };
    body.on("data", onData);
    body.once("end", onEnd);
    body.once("error", reject);
  });
}
