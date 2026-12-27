import {
  aiProviderRoutes,
  problemTypes,
  type AiProvider,
  type AiProviderModels,
} from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { AuditLog } from "../audit/audit-log.ts";
import { recordSettingsChange, type SettingsChange } from "../audit/settings-changes.ts";
import type { Clock } from "../clock.ts";
import { HttpProblem } from "../http/problems.ts";
import { RateLimiter, type RateLimitRule } from "../http/rate-limit.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { AiProviderCalls } from "./ai-provider-calls.ts";
import type { AiProviderClient } from "./ai-provider-client.ts";
import type { AiProviderSettings } from "./ai-provider-settings.ts";

/** Tests and model lists reach outside the server, and a test may cost money. */
export const AI_PROVIDER_TRY_LIMITS: readonly RateLimitRule[] = [{ limit: 10, windowMs: 60_000 }];

export interface AiProviderHandlersDependencies {
  readonly settings: AiProviderSettings;
  readonly calls: AiProviderCalls;
  readonly client: AiProviderClient;
  readonly languageOf: (memberId: string) => Language;
  readonly timeZoneOf: (memberId: string) => string;
  /** Where each change is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
  readonly clock: Clock;
}

/**
 * The handlers of Settings › Integrations › AI provider (docs/integrations/ai-provider.md): the
 * provider, never its key, its test and its models.
 */
export function createAiProviderHandlers(
  dependencies: AiProviderHandlersDependencies,
): RouteHandlers {
  const { settings, calls, client, languageOf, timeZoneOf, auditLog, clock } = dependencies;
  const tries = new RateLimiter(AI_PROVIDER_TRY_LIMITS, clock);
  const countTry = (memberId: string): void => {
    tries.assertAllowed(
      memberId,
      "A connection is tried 10 times a minute. Try again in a minute.",
    );
    tries.record(memberId);
  };

  return {
    ...handle(aiProviderRoutes.getAiProvider, () => ({
      status: 200,
      body: { provider: settings.current() },
    })),
    ...handle(aiProviderRoutes.changeAiProvider, ({ body }, context) => {
      const before = settings.current();
      const connection = settings.tried(body);
      const testedForm = connection === null ? undefined : calls.testedForm(connection, body.model);
      const result = settings.save(body, testedForm, callerId(context));
      if (!result.saved) {
        throw new HttpProblem(409, problemTypes.aiProviderNotTested, {
          detail: "Test this connection first; it can be turned on once the test passes.",
        });
      }
      recordSettingsChange(auditLog, context, {
        setting: "ai-provider",
        before: auditedValues(before),
        after: auditedValues(result.provider),
        keyChanged: result.keyChanged,
      });
      return { status: 200, body: { provider: result.provider } };
    }),
    ...handle(aiProviderRoutes.removeAiProvider, (_input, context) => {
      const before = settings.current();
      settings.remove();
      recordSettingsChange(auditLog, context, {
        setting: "ai-provider",
        before: auditedValues(before),
        after: auditedValues(null),
        keyChanged: false,
      });
      return { status: 204 };
    }),
    ...handle(aiProviderRoutes.testAiProvider, async ({ body }, context) => {
      const memberId = callerId(context);
      countTry(memberId);
      const result = await calls.test(body, {
        now: clock.now(),
        timeZone: timeZoneOf(memberId),
        language: languageOf(memberId),
      });
      return { status: 200, body: result };
    }),
    ...handle(aiProviderRoutes.listAiProviderModels, async ({ body }, context) => {
      countTry(callerId(context));
      const connection = settings.tried(body);
      const models: AiProviderModels =
        connection === null
          ? { models: [], failure: "key-unreadable" }
          : await client.models(connection);
      return { status: 200, body: models };
    }),
  };
}

function callerId({ caller }: RequestContext): string {
  if (caller === null) throw new Error("An admin route ran without a caller");
  return caller.memberId;
}

type AuditedProviderValues = Extract<SettingsChange, { setting: "ai-provider" }>["before"];

/** The provider as the audit log keeps it: whether a key is set, never the key. */
function auditedValues(provider: AiProvider | null): AuditedProviderValues {
  const modules = provider?.modules ?? [];
  return {
    kind: provider?.kind ?? null,
    on: provider?.on ?? false,
    address: provider?.address ?? null,
    homeNetwork: provider?.homeNetwork ?? false,
    keySet: provider?.keySet ?? false,
    model: provider?.model ?? null,
    calendar: modules.includes("calendar"),
    shoppingList: modules.includes("shopping-list"),
    tasks: modules.includes("tasks"),
    childrenMayUse: provider?.childrenMayUse ?? false,
  };
}
