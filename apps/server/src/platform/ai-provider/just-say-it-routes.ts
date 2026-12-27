import type { ServerResponse } from "node:http";
import {
  justSayItRoutes,
  problemTypes,
  type AiProvider,
  type AiProviderModule,
  type SentTo,
  type SuggestionKind,
} from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { Clock } from "../clock.ts";
import type { Caller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import { RateLimiter, type RateLimitRule } from "../http/rate-limit.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { ModuleAccess } from "../live-updates/audience-filter.ts";
import type { ModuleMembers } from "../modules/index.ts";
import { isAdminReason, type AiProviderCalls } from "./ai-provider-calls.ts";
import type { CallFailure } from "./ai-provider-client.ts";
import type { AiProviderSettings } from "./ai-provider-settings.ts";
import type { NamedMember } from "./suggestions.ts";

/** A sentence may cost money, so a member has a fixed number an hour. */
export const SENTENCE_LIMITS: readonly RateLimitRule[] = [{ limit: 30, windowMs: 60 * 60_000 }];
/** Sentences asked about at once, one per member, as a small local model answers slowly. */
export const SENTENCES_AT_ONCE = 4;

const kindOf: Readonly<Record<AiProviderModule, SuggestionKind>> = {
  calendar: "event",
  "shopping-list": "shopping-item",
  tasks: "task",
};

export interface JustSayItHandlersDependencies {
  readonly settings: AiProviderSettings;
  readonly calls: AiProviderCalls;
  readonly moduleAccess: ModuleAccess;
  readonly members: Pick<ModuleMembers, "list" | "permissionFor">;
  readonly languageOf: (memberId: string) => Language;
  readonly timeZoneOf: (memberId: string) => string;
  readonly familyTimeZone: () => string;
  readonly clock: Clock;
}

/**
 * The handlers of "Just say it" (docs/integrations/ai-provider.md#just-say-it). They add nothing,
 * and never log or keep a sentence, its answer or its suggestions.
 */
export function createJustSayItHandlers(
  dependencies: JustSayItHandlersDependencies,
): RouteHandlers {
  const { settings, calls, moduleAccess, members, languageOf, timeZoneOf, clock } = dependencies;
  const sentences = new RateLimiter(SENTENCE_LIMITS, clock);
  const asking = new Set<string>();

  const kindsFor = (caller: Caller, provider: AiProvider): SuggestionKind[] =>
    caller.role === "child" && !provider.childrenMayUse
      ? []
      : provider.modules
          .filter(
            (module) =>
              moduleAccess.isOn(module) && moduleAccess.permissionFor(caller, module) === "edit",
          )
          .map((module) => kindOf[module]);
  const membersOf = (module: AiProviderModule): NamedMember[] =>
    members
      .list()
      .filter((member) => members.permissionFor({ ...member, isAdmin: false }, module) !== "none");

  return {
    ...handle(justSayItRoutes.getJustSayIt, (_input, context) => {
      const provider = settings.current();
      const kinds = provider?.on === true ? kindsFor(callerOf(context), provider) : [];
      const available = provider !== null && kinds.length > 0;
      return {
        status: 200,
        body: {
          available,
          kinds,
          sentTo: available ? receiverOf(provider) : null,
          needsAdmin: available && provider.needsAdmin !== null,
        },
      };
    }),
    ...handle(justSayItRoutes.suggestFromSentence, async ({ body }, context, { reply }) => {
      const caller = callerOf(context);
      const { memberId } = caller;
      const provider = settings.current();
      const saved = settings.saved();
      if (provider?.on !== true || saved === null) {
        throw new HttpProblem(409, problemTypes.aiProviderOff, { detail: "No AI provider is on." });
      }
      const kinds = kindsFor(caller, provider);
      if (kinds.length === 0) {
        throw new HttpProblem(403, problemTypes.forbidden, {
          detail: 'You may not use "Just say it", or may add none of what it suggests.',
        });
      }
      const receiver = receiverOf(provider);
      if (receiver.receiver !== body.sentTo.receiver || receiver.host !== body.sentTo.host) {
        throw new HttpProblem(409, problemTypes.aiProviderChanged, {
          detail: "The sentence would go to another AI provider than the member was told.",
        });
      }
      if (asking.has(memberId)) {
        throw new HttpProblem(429, problemTypes.rateLimited, {
          detail: "One sentence at a time. Wait for the answer to the last one.",
          headers: { "retry-after": "5" },
        });
      }
      sentences.assertAllowed(memberId, "Too many sentences this hour. Try again later.");
      if (asking.size >= SENTENCES_AT_ONCE) throw problemOf("busy");

      sentences.record(memberId);
      asking.add(memberId);
      try {
        const now = clock.now();
        const timeZone = timeZoneOf(memberId);
        const result = await calls.suggest(
          saved,
          {
            sentence: body.sentence,
            now,
            timeZone,
            language: languageOf(memberId),
            kinds,
          },
          {
            kinds,
            memberId,
            memberTimeZone: timeZone,
            familyTimeZone: dependencies.familyTimeZone(),
            eventMembers: membersOf("calendar"),
            taskMembers: membersOf("tasks"),
          },
          leftSignal(reply.raw),
        );
        if (result.kind === "suggested") {
          return { status: 200, body: { suggestions: [...result.suggestions] } };
        }
        if (result.failure !== "cancelled") {
          context.log.warn({ failure: result.failure }, "The AI provider gave no suggestions");
        }
        throw problemOf(result.failure);
      } finally {
        asking.delete(memberId);
      }
    }),
  };
}

function callerOf({ caller }: RequestContext): Caller {
  if (caller === null) throw new Error("A member route ran without a caller");
  return caller;
}

/** Aborts once the client leaves before its answer, such as when the member taps Stop. */
function leftSignal(response: ServerResponse): AbortSignal {
  const left = new AbortController();
  response.once("close", () => {
    if (!response.writableEnded) left.abort();
  });
  return left.signal;
}

function receiverOf({ kind, address, homeNetwork }: AiProvider): SentTo {
  if (kind === "claude" || address === null) return { receiver: "claude", host: null };
  if (homeNetwork) return { receiver: "home-network", host: null };
  const { host } = new URL(address);
  return host === "api.openai.com"
    ? { receiver: "openai", host: null }
    : { receiver: "other", host };
}

/** What the member is told: only whether to try again, say it another way or ask an admin. */
function problemOf(failure: CallFailure): HttpProblem {
  if (isAdminReason(failure)) {
    return new HttpProblem(502, problemTypes.aiProviderNeedsAdmin, {
      detail: "The AI provider refuses requests until an admin looks at its settings.",
    });
  }
  return failure === "answer-not-usable"
    ? new HttpProblem(502, problemTypes.aiAnswerNotUsable, {
        detail: "The AI provider's answer can't be used. Try saying it another way.",
      })
    : new HttpProblem(502, problemTypes.aiProviderNotAnswering, {
        detail: "The AI provider isn't answering, or is busy. Try again in a moment.",
      });
}
