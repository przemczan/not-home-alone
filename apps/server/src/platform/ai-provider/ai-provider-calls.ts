import { createHmac, randomBytes } from "node:crypto";
import {
  aiProviderAdminReasons,
  suggestionKinds,
  type AiProviderAdminReason,
  type AiProviderFailure,
  type AiProviderKind,
  type AiProviderTest,
  type AiProviderTestResult,
  type Suggestion,
} from "@nothomealone/contracts";
import {
  answerTimeoutMs,
  parsedJson,
  type AiProviderClient,
  type AskOptions,
  type CallFailure,
} from "./ai-provider-client.ts";
import type {
  AiProviderSettings,
  ProviderConnection,
  SavedProvider,
} from "./ai-provider-settings.ts";
import type { Question } from "./question.ts";
import { CLAUDE_REQUEST_FORM, openAiRequestForms, type RequestForm } from "./request-form.ts";
import { suggestionsOf, type SuggestionContext } from "./suggestions.ts";

/** What a test sends, made up so that it tells nothing of the family. */
const TEST_SENTENCE = "buy milk";

/** Whether a member's sentence got suggestions; empty when nothing to add was found. */
export type SuggestResult =
  | { readonly kind: "suggested"; readonly suggestions: readonly Suggestion[] }
  | { readonly kind: "failed"; readonly failure: CallFailure };

export interface AiProviderCallsDependencies {
  readonly client: AiProviderClient;
  readonly settings: AiProviderSettings;
  /** Told the first time calls fail until an admin does something. */
  readonly alertAdmins: (reason: AiProviderAdminReason) => void;
}

/**
 * The calls that get suggestions from the provider: an admin's test, and members' sentences. It
 * keeps whether the provider needs an admin, and the last connection that passed a test, so one can
 * be tested before it is saved.
 */
export class AiProviderCalls {
  readonly #client: AiProviderClient;
  readonly #settings: AiProviderSettings;
  readonly #alertAdmins: (reason: AiProviderAdminReason) => void;
  /** This run's own, as the connections it keeps hold a key. */
  readonly #fingerprintKey = randomBytes(32);
  #lastPassed: { readonly fingerprint: string; readonly form: RequestForm } | undefined;

  constructor(dependencies: AiProviderCallsDependencies) {
    this.#client = dependencies.client;
    this.#settings = dependencies.settings;
    this.#alertAdmins = dependencies.alertAdmins;
  }

  /** The form of request a test of this very connection found, if it is the last that passed. */
  testedForm(connection: ProviderConnection, model: string): RequestForm | undefined {
    const passed = this.#lastPassed;
    return passed?.fingerprint === this.#fingerprint(connection, model) ? passed.form : undefined;
  }

  /** Tries the made-up sentence, in each form the kind may take until one gets a usable answer. */
  async test(
    tested: AiProviderTest,
    asked: Pick<Question, "now" | "timeZone" | "language">,
  ): Promise<AiProviderTestResult> {
    const connection = this.#settings.tried(tested);
    if (connection === null) return { passed: false, milliseconds: 0, failure: "key-unreadable" };
    const { model } = tested;
    const question = { ...asked, sentence: TEST_SENTENCE, kinds: suggestionKinds };
    const context: SuggestionContext = {
      kinds: suggestionKinds,
      memberId: "",
      memberTimeZone: asked.timeZone,
      familyTimeZone: asked.timeZone,
      eventMembers: [],
      taskMembers: [],
    };
    const deadline = performance.now() + answerTimeoutMs(connection);
    let failure: AiProviderFailure = "answer-not-usable";
    let milliseconds = 0;
    for (const form of formsOf(connection.kind)) {
      const startedAt = performance.now();
      const timeoutMs = Math.ceil(deadline - startedAt);
      if (timeoutMs <= 0) break;
      const result = await this.#ask(connection, model, form, question, context, { timeoutMs });
      milliseconds = Math.round(performance.now() - startedAt);
      if (result.kind === "suggested" && result.suggestions.length > 0) {
        this.#passed(connection, model, form);
        return { passed: true, milliseconds, failure: null };
      }
      failure = result.kind === "failed" ? uncancelled(result.failure) : "answer-not-usable";
      // Only a refused form or an answer that isn't as asked may do better in another form.
      if (failure !== "request-refused" && failure !== "answer-not-usable") break;
    }
    return { passed: false, milliseconds, failure };
  }

  /** Asks the saved provider, once, and keeps whether it needs an admin. */
  async suggest(
    saved: SavedProvider,
    question: Question,
    context: SuggestionContext,
    signal: AbortSignal,
  ): Promise<SuggestResult> {
    const { connection, model, requestForm, version } = saved;
    if (connection === null) {
      this.#needsAdmin(version, "key-unreadable");
      return { kind: "failed", failure: "key-unreadable" };
    }
    if (requestForm === null) throw new Error("An AI provider that is on has no request form");
    const result = await this.#ask(connection, model, requestForm, question, context, {
      timeoutMs: answerTimeoutMs(connection),
      signal,
    });
    if (result.kind === "suggested") {
      this.#settings.worked(version);
      return result;
    }
    const failure = refusedFor(connection.kind, result.failure);
    if (isAdminReason(failure)) this.#needsAdmin(version, failure);
    return { kind: "failed", failure };
  }

  async #ask(
    connection: ProviderConnection,
    model: string,
    form: RequestForm,
    question: Question,
    context: SuggestionContext,
    options: AskOptions,
  ): Promise<SuggestResult> {
    const answer = await this.#client.ask(connection, model, form, question, options);
    if (answer.kind === "failed") return answer;
    const suggestions = suggestionsOf(parsedJson(answer.text), context);
    return suggestions === null
      ? { kind: "failed", failure: "answer-not-usable" }
      : { kind: "suggested", suggestions };
  }

  #passed(connection: ProviderConnection, model: string, form: RequestForm): void {
    const fingerprint = this.#fingerprint(connection, model);
    this.#lastPassed = { fingerprint, form };
    const saved = this.#settings.saved();
    if (saved === null || saved.connection === null) return;
    if (this.#fingerprint(saved.connection, saved.model) === fingerprint) {
      this.#settings.worked(saved.version, form);
    }
  }

  #needsAdmin(version: string, reason: AiProviderAdminReason): void {
    if (this.#settings.needsAdmin(version, reason)) this.#alertAdmins(reason);
  }

  #fingerprint(connection: ProviderConnection, model: string): string {
    const { kind, address, homeNetwork, key } = connection;
    return createHmac("sha256", this.#fingerprintKey)
      .update(JSON.stringify([kind, address, homeNetwork, key, model]))
      .digest("base64");
  }
}

/** Whether the failure lasts until an admin does something. */
export function isAdminReason(failure: CallFailure): failure is AiProviderAdminReason {
  return (aiProviderAdminReasons as readonly string[]).includes(failure);
}

/**
 * Claude refuses a request that passed the test only for the account, such as at a spend limit,
 * which it answers with 400. Another service may refuse the sentence itself, as a filter does.
 */
function refusedFor(kind: AiProviderKind, failure: CallFailure): CallFailure {
  return failure === "request-refused" && kind !== "claude" ? "answer-not-usable" : failure;
}

function uncancelled(failure: CallFailure): AiProviderFailure {
  if (failure === "cancelled") throw new Error("A test can't be cancelled");
  return failure;
}

function formsOf(kind: AiProviderKind): readonly RequestForm[] {
  return kind === "claude" ? [CLAUDE_REQUEST_FORM] : openAiRequestForms.map(({ key }) => key);
}
