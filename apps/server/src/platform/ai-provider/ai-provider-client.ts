import type { AiProviderFailure, AiProviderModels } from "@nothomealone/contracts";
import { AI_PROVIDER_MODEL_MAX_LENGTH } from "@nothomealone/contracts";
import { z } from "zod";
import type {
  OutgoingReach,
  OutgoingRequest,
  OutgoingRequestFailure,
  OutgoingRequests,
} from "../outgoing-requests/outgoing-request.ts";
import type { ProviderConnection } from "./ai-provider-settings.ts";
import { answerSchema, INSTRUCTION, messageOf, type Question } from "./question.ts";
import { CLAUDE_REQUEST_FORM, openAiRequestForms, type RequestForm } from "./request-form.ts";

const CLAUDE_ADDRESS = "https://api.anthropic.com/v1";
const CLAUDE_VERSION = "2026-10-21";

/** Far more than ten suggestions take, but no more memory than the server can spare. */
const ANSWER_MAX_BYTES = 1024 * 1024;
const MODELS_TIMEOUT_MS = 15_000;
const MODELS_MAX = 1000;
/** Ten suggestions, with room for a model that thinks first; Claude thinks by default. */
const OPENAI_ANSWER_TOKENS = 4096;
const CLAUDE_ANSWER_TOKENS = 8192;

export type CallFailure = AiProviderFailure | "cancelled";

/** The answer's text, unread, or why there is none. */
export type AskResult =
  | { readonly kind: "answered"; readonly text: string }
  | { readonly kind: "failed"; readonly failure: CallFailure };

export interface AskOptions {
  readonly timeoutMs: number;
  /** Aborts the call when nobody waits for its answer. */
  readonly signal?: AbortSignal | undefined;
}

/** How long an answer may take: a local model may have to load first. */
export function answerTimeoutMs({ kind }: Pick<ProviderConnection, "kind">): number {
  return kind === "claude" ? 30_000 : 60_000;
}

const openAiAnswer = z.object({
  choices: z.tuple(
    [
      z.object({
        finish_reason: z.literal("stop"),
        message: z.object({ content: z.string(), refusal: z.null().optional() }),
      }),
    ],
    z.unknown(),
  ),
});

const claudeAnswer = z.object({
  stop_reason: z.literal("end_turn"),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
});

const modelList = z.object({
  data: z.array(z.object({ id: z.string(), display_name: z.string().optional() })),
});

/** Codes both APIs give an error for used-up credit, whatever its status. */
const providerError = z.object({
  error: z.object({
    code: z.string().nullish(),
    type: z.string().nullish(),
    details: z.object({ error_code: z.string().nullish() }).nullish(),
  }),
});

/**
 * Speaks to the two kinds of provider over plain HTTP
 * (docs/integrations/decisions/0007-ai-provider-and-just-say-it.md). It never retries, as a call
 * may cost money, and never logs, as both ways hold what a member typed.
 */
export class AiProviderClient {
  readonly #requests: OutgoingRequests;

  constructor(requests: OutgoingRequests) {
    this.#requests = requests;
  }

  async ask(
    connection: ProviderConnection,
    model: string,
    form: RequestForm,
    question: Question,
    options: AskOptions,
  ): Promise<AskResult> {
    const answer = await this.#call(connection, {
      ...(form === CLAUDE_REQUEST_FORM
        ? { path: "/messages", body: claudeBody(model, question) }
        : { path: "/chat/completions", body: openAiBody(model, form, question) }),
      ...options,
    });
    if (answer.kind === "failed") return answer;
    const text = form === CLAUDE_REQUEST_FORM ? claudeText(answer.json) : openAiText(answer.json);
    return text === undefined ? failed("answer-not-usable") : { kind: "answered", text };
  }

  async models(connection: ProviderConnection): Promise<AiProviderModels> {
    const answer = await this.#call(connection, {
      path: connection.kind === "claude" ? `/models?limit=${String(MODELS_MAX)}` : "/models",
      timeoutMs: MODELS_TIMEOUT_MS,
    });
    if (answer.kind === "failed") {
      if (answer.failure === "cancelled") throw new Error("A list of models can't be cancelled");
      return { models: [], failure: answer.failure };
    }
    const list = modelList.safeParse(answer.json);
    if (!list.success) return { models: [], failure: "answer-not-usable" };
    const models = list.data.data
      .filter(({ id }) => id !== "" && id.length <= AI_PROVIDER_MODEL_MAX_LENGTH)
      .slice(0, MODELS_MAX)
      .map(({ id, display_name: name }) => ({ id, name: name ?? id }));
    return { models, failure: null };
  }

  async #call(
    connection: ProviderConnection,
    call: AskOptions & { readonly path: string; readonly body?: object },
  ): Promise<
    | { readonly kind: "answered"; readonly json: unknown }
    | { readonly kind: "failed"; readonly failure: CallFailure }
  > {
    const isClaude = connection.kind === "claude";
    const request: OutgoingRequest = {
      url: new URL(`${isClaude ? CLAUDE_ADDRESS : (connection.address ?? "")}${call.path}`),
      reach: reachOf(connection),
      method: call.body === undefined ? "GET" : "POST",
      headers: {
        accept: "application/json",
        ...(call.body === undefined ? {} : { "content-type": "application/json" }),
        ...(connection.key === null ? {} : { authorization: `Bearer ${connection.key}` }),
        ...(isClaude ? { "anthropic-version": CLAUDE_VERSION } : {}),
      },
      ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
      maxBytes: ANSWER_MAX_BYTES,
      timeoutMs: call.timeoutMs,
      ...(call.signal === undefined ? {} : { signal: call.signal }),
    };
    const result = await this.#requests.send(request);
    if (result.kind === "failed") return failed(failureOfRequest(result.reason));
    const json = parsedJson(result.body.toString("utf8"));
    const failure = failureOfStatus(result.status, json);
    return failure === undefined ? { kind: "answered", json } : failed(failure);
  }
}

/** The text's JSON value, or undefined when it isn't JSON. */
export function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function reachOf({ homeNetwork }: ProviderConnection): OutgoingReach {
  return homeNetwork ? "home-network-or-own-machine" : "public";
}

function claudeBody(model: string, question: Question): object {
  return {
    model,
    max_tokens: CLAUDE_ANSWER_TOKENS,
    system: INSTRUCTION,
    messages: [{ role: "user", content: messageOf(question) }],
    output_config: { format: { type: "json_schema", schema: answerSchema(question.kinds) } },
  };
}

function openAiBody(
  model: string,
  form: Exclude<RequestForm, typeof CLAUDE_REQUEST_FORM>,
  question: Question,
): object {
  const { schema, limit } =
    openAiRequestForms.find(({ key }) => key === form) ?? openAiRequestForms[0];
  return {
    model,
    messages: [
      { role: "system", content: INSTRUCTION },
      { role: "user", content: messageOf(question) },
    ],
    [limit]: OPENAI_ANSWER_TOKENS,
    response_format: schema
      ? {
          type: "json_schema",
          json_schema: { name: "suggestions", strict: true, schema: answerSchema(question.kinds) },
        }
      : { type: "json_object" },
  };
}

/** Undefined for an answer cut, refused or in no form known. */
function openAiText(json: unknown): string | undefined {
  return openAiAnswer.safeParse(json).data?.choices[0].message.content;
}

function claudeText(json: unknown): string | undefined {
  // A model that thinks answers a block of thinking first.
  return claudeAnswer.safeParse(json).data?.content.find(({ type }) => type === "text")?.text;
}

function failureOfRequest(reason: OutgoingRequestFailure): CallFailure {
  switch (reason) {
    case "too-large":
    case "unexpected-answer":
      return "answer-not-usable";
    default:
      return reason;
  }
}

/** Why the status is no answer, or undefined for a success. */
function failureOfStatus(status: number, json: unknown): AiProviderFailure | undefined {
  if (status >= 200 && status < 300) return undefined;
  if (status >= 400 && status < 500 && isOutOfCredit(json)) return "no-credit";
  switch (status) {
    case 401:
    case 403:
      return "key-refused";
    case 402:
      return "no-credit";
    case 404:
      return "not-found";
    case 408:
    case 429:
      return "busy";
    default:
      if (status >= 500) return "busy";
      // No redirect is followed, as the key would go with it, so the address is the wrong one.
      return status < 400 ? "not-found" : "request-refused";
  }
}

function isOutOfCredit(json: unknown): boolean {
  const error = providerError.safeParse(json).data?.error;
  return [error?.code, error?.type, error?.details?.error_code].some(
    (code) => code === "insufficient_quota" || code?.endsWith("_spend_limit_reached") === true,
  );
}

function failed(failure: CallFailure): { readonly kind: "failed"; readonly failure: CallFailure } {
  return { kind: "failed", failure };
}
