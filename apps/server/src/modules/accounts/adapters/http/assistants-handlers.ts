import {
  assistantSettingsRoutes,
  assistantSignInRoutes,
  ownAssistantsRoutes,
  type Assistant,
  type AssistantSettings as AssistantSettingsBody,
} from "@nothomealone/contracts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { AssistantSignIn } from "../../application/assistant-sign-in.ts";
import type { ManageAssistantSettings, OwnAssistants } from "../../application/assistants.ts";
import { inShownOrder, type AssistantSettings } from "../../domain/assistant-settings.ts";
import type { Connection } from "../../domain/connection.ts";
import { signedInCaller } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** Members' assistants: an admin's settings, a member's own, and allowing one to connect. */
export interface AssistantsServices {
  readonly manageAssistantSettings: ManageAssistantSettings;
  readonly ownAssistants: OwnAssistants;
  readonly assistantSignIn: AssistantSignIn;
  /** The MCP server's address, which a member gives an app. */
  readonly assistantsAddress: string;
}

export function createAssistantsHandlers(services: AssistantsServices): RouteHandlers {
  const { manageAssistantSettings, ownAssistants, assistantSignIn } = services;
  return {
    ...handle(assistantSettingsRoutes.getAssistantSettings, (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: settingsBody(manageAssistantSettings.read(signedInCaller(context))),
      })),
    ),
    ...handle(assistantSettingsRoutes.changeAssistantSettings, ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: settingsBody(
          manageAssistantSettings.change(signedInCaller(context), body, auditOriginOf(context)),
        ),
      })),
    ),
    ...handle(ownAssistantsRoutes.listOwnAssistants, (_input, context) =>
      answeringProblems(() => {
        const own = ownAssistants.list(signedInCaller(context));
        return {
          status: 200,
          body: {
            assistants: own.assistants.map(assistantBody),
            allowed: own.allowed,
            offeredModules: [...own.offeredModules],
            address: services.assistantsAddress,
          },
        };
      }),
    ),
    ...handle(ownAssistantsRoutes.changeOwnAssistant, ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: assistantBody(
          ownAssistants.change(
            signedInCaller(context),
            params.connectionId,
            body,
            auditOriginOf(context),
          ),
        ),
      })),
    ),
    ...handle(ownAssistantsRoutes.endOwnAssistant, ({ params }, context) =>
      answeringProblems(() => {
        ownAssistants.end(signedInCaller(context), params.connectionId, auditOriginOf(context));
        return { status: 204 };
      }),
    ),
    ...handle(assistantSignInRoutes.readAssistantSignIn, ({ query }, context) =>
      answeringProblems(async () => {
        const checked = await assistantSignIn.read(signedInCaller(context), query);
        return { status: 200, body: { ...checked, modules: [...checked.modules] } };
      }),
    ),
    ...handle(assistantSignInRoutes.allowAssistantSignIn, ({ body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: { redirectTo: await assistantSignIn.allow(signedInCaller(context), body) },
      })),
    ),
  };
}

function settingsBody({ allowed, modules }: AssistantSettings): AssistantSettingsBody {
  return { allowed, modules: inShownOrder(modules) };
}

function assistantBody(assistant: Connection): Assistant {
  return {
    id: assistant.id,
    name: assistant.name,
    createdAt: assistant.createdAt.toISOString(),
    lastUsedAt: assistant.lastUsedAt?.toISOString() ?? null,
    modules: inShownOrder(assistant.modules.map(({ key }) => key)),
    outsideCalendars: assistant.outsideCalendars,
  };
}
