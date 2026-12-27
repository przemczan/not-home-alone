// A member's view of the instance's HTTP API, as the web app calls it: the session cookie, the
// instance's Origin and the x-nha-request header (apps/server/src/platform/http/request-origin.ts).
// Every answer is checked against the route's schema in @nothomealone/contracts.
import { setTimeout as sleep } from "node:timers/promises";
import {
  accountsRoutes,
  chatRoutes,
  problemTypes,
  shoppingListRoutes,
  type AddedMember,
  type ChatConversation,
  type ChatMessage,
  type CompletedSetup,
  type Role,
  type SetupLinkDetails,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListDetails,
  type SignedInSession,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import type { z } from "zod";
import type { AuthenticatorApp } from "./totp.ts";

export class ApiError extends Error {
  override readonly name = "ApiError";
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The most a rate-limited call waits in all before it gives up, as seeding many members may. */
const RATE_LIMIT_PATIENCE_MS = 5 * 60 * 1000;

/** A route as the contracts define it: its method, path and the schema of its answer. */
interface Call<Answer extends z.ZodType> {
  readonly method: string;
  readonly path: string;
  readonly answer: Answer;
  readonly body?: unknown;
  /** Gives up on the call when it aborts, such as a post whose files take too long to prepare. */
  readonly signal?: AbortSignal;
}

/** A request as {@link ApiSession.send} sends it, besides what every call carries. */
export interface Request {
  readonly method: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
  readonly signal?: AbortSignal;
}

export function withParameter(path: string, name: string, value: string): string {
  return path.replace(`:${name}`, encodeURIComponent(value));
}

/** One signed-in browser: the cookies the instance set, sent back on every call and socket. */
export class ApiSession {
  readonly baseUrl: string;
  readonly origin: string;
  readonly #cookies = new Map<string, string>();

  constructor(baseUrl: string, origin: string) {
    this.baseUrl = baseUrl;
    this.origin = origin;
  }

  /**
   * What every request and live-updates socket of this browser carries: its cookies, the
   * instance's Origin and x-nha-request.
   */
  get callerHeaders(): Readonly<Record<string, string>> {
    const cookie = [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    return {
      origin: this.origin,
      "x-nha-request": "1",
      ...(cookie === "" ? {} : { cookie }),
    };
  }

  /** Sends a request as this caller. */
  async send(path: string, request: Request): Promise<Response> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method: request.method,
      headers: {
        ...this.callerHeaders,
        ...request.headers,
      },
      ...(request.body === undefined ? {} : { body: request.body }),
      ...(request.signal === undefined ? {} : { signal: request.signal }),
    });
    this.#keepCookies(response.headers.getSetCookie());
    return response;
  }

  async call<Answer extends z.ZodType>(call: Call<Answer>): Promise<z.output<Answer>> {
    const method = call.method.toUpperCase();
    const deadline = Date.now() + RATE_LIMIT_PATIENCE_MS;
    for (;;) {
      const response = await this.send(call.path, {
        method,
        ...(call.body === undefined
          ? {}
          : { headers: { "content-type": "application/json" }, body: JSON.stringify(call.body) }),
        ...(call.signal === undefined ? {} : { signal: call.signal }),
      });
      const text = await response.text();
      if (response.ok) {
        const json: unknown = JSON.parse(text);
        return call.answer.parse(json);
      }

      // 429 is a rate limit; 503 with Retry-After is `busy`, such as the one media slot taken.
      const retryAfter = response.headers.get("retry-after");
      const retryAfterSeconds = Number(retryAfter ?? "1");
      const retried = response.status === 429 || (response.status === 503 && retryAfter !== null);
      if (retried && Date.now() + retryAfterSeconds * 1000 < deadline) {
        await sleep(retryAfterSeconds * 1000);
        continue;
      }
      throw new ApiError(
        response.status,
        `${method} ${call.path} answered ${String(response.status)}: ${text}`,
      );
    }
  }

  /** Deletes what is at the path, which the instance answers with no body. */
  async delete(path: string): Promise<void> {
    const response = await this.send(path, { method: "DELETE" });
    if (!response.ok) {
      throw new ApiError(
        response.status,
        `DELETE ${path} answered ${String(response.status)}: ${await response.text()}`,
      );
    }
  }

  completeSetup(
    token: string,
    fields: {
      readonly username?: string;
      readonly displayName?: string;
      readonly timeZone?: string;
      readonly password: string;
      readonly secondFactor?: { readonly enrolmentToken: string; readonly code: string };
    },
  ): Promise<CompletedSetup> {
    const route = accountsRoutes.completeSetup;
    return this.call({ ...route, answer: route.responses[200], body: { token, ...fields } });
  }

  /** What a set-up link sets up, without using it. */
  inspectSetupLink(token: string): Promise<SetupLinkDetails> {
    const route = accountsRoutes.inspectSetupLink;
    return this.call({ ...route, answer: route.responses[200], body: { token } });
  }

  /** Starts the authenticator app a first-admin link enrols: its setup key and enrolment token. */
  startSetupSecondFactor(token: string): Promise<TotpEnrolment> {
    const route = accountsRoutes.startSetupSecondFactor;
    return this.call({ ...route, answer: route.responses[200], body: { token } });
  }

  /**
   * Signs in with a password, then, for a member with a second factor, a code of their
   * authenticator app; without the app, such a member can't be signed in.
   */
  async signIn(
    username: string,
    password: string,
    app?: AuthenticatorApp,
  ): Promise<SignedInSession> {
    const route = accountsRoutes.signIn;
    const result = await this.call({
      ...route,
      answer: route.responses[200],
      body: { username, password },
    });
    if (result.signedIn) return result;
    if (app === undefined) {
      throw new Error(
        `${username} needs a second factor to sign in, and the load tool has no app for them`,
      );
    }
    try {
      return await this.#verifyTotp((await app.nextCode()).code);
    } catch (error) {
      // Another run may have used this step already: a code of a later one is taken.
      if (!(error instanceof ApiError && error.message.includes(problemTypes.secondFactorFailed))) {
        throw error;
      }
      return this.#verifyTotp(await app.codeAfterRefusal());
    }
  }

  #verifyTotp(code: string): Promise<SignedInSession> {
    const route = accountsRoutes.verifySecondFactor;
    return this.call({
      ...route,
      answer: route.responses[200],
      body: { method: "totp", code },
    });
  }

  addMember(username: string, displayName: string, role: Role): Promise<AddedMember> {
    const route = accountsRoutes.addMember;
    return this.call({
      ...route,
      answer: route.responses[201],
      body: { username, displayName, role },
    });
  }

  createList(name: string): Promise<ShoppingList> {
    const route = shoppingListRoutes.createShoppingList;
    return this.call({ ...route, answer: route.responses[201], body: { name } });
  }

  getList(listId: string): Promise<ShoppingListDetails> {
    const route = shoppingListRoutes.getShoppingList;
    return this.call({
      ...route,
      path: withParameter(route.path, "listId", listId),
      answer: route.responses[200],
    });
  }

  addItem(listId: string, name: string): Promise<ShoppingItem> {
    const route = shoppingListRoutes.addShoppingItem;
    return this.call({
      ...route,
      path: withParameter(route.path, "listId", listId),
      answer: route.responses[201],
      body: { name },
    });
  }

  tickItem(itemId: string): Promise<ShoppingItem> {
    const route = shoppingListRoutes.tickShoppingItem;
    return this.call({
      ...route,
      path: withParameter(route.path, "itemId", itemId),
      answer: route.responses[200],
    });
  }

  untickItem(itemId: string): Promise<ShoppingItem> {
    const route = shoppingListRoutes.untickShoppingItem;
    return this.call({
      ...route,
      path: withParameter(route.path, "itemId", itemId),
      answer: route.responses[200],
    });
  }

  async listConversations(): Promise<readonly ChatConversation[]> {
    const route = chatRoutes.listConversations;
    return (await this.call({ ...route, answer: route.responses[200] })).conversations;
  }

  /** Posts a message with files, by the `Upload-File-Id`s of the member's finished uploads. */
  postMessage(
    conversationId: string,
    message: { readonly text: string; readonly fileIds: readonly string[] },
    signal?: AbortSignal,
  ): Promise<ChatMessage> {
    const route = chatRoutes.postMessage;
    return this.call({
      ...route,
      path: withParameter(route.path, "conversationId", conversationId),
      answer: route.responses[201],
      body: message,
      ...(signal === undefined ? {} : { signal }),
    });
  }

  /** The conversation's newest page of messages, newest first. */
  async listMessages(conversationId: string): Promise<readonly ChatMessage[]> {
    const route = chatRoutes.listMessages;
    const page = await this.call({
      ...route,
      path: withParameter(route.path, "conversationId", conversationId),
      answer: route.responses[200],
    });
    return page.messages;
  }

  #keepCookies(setCookies: readonly string[]): void {
    for (const setCookie of setCookies) {
      const [pair = "", ...attributes] = setCookie.split(";");
      const separator = pair.indexOf("=");
      if (separator <= 0) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      const expired = attributes.some((attribute) => /^\s*max-age\s*=\s*0\s*$/i.test(attribute));
      if (value === "" || expired) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }
}

/** An app's view of the API, such as Home Assistant's: an integration session's token, no browser. */
export class TokenSession extends ApiSession {
  readonly #token: string;

  constructor(baseUrl: string, token: string) {
    super(baseUrl, new URL(baseUrl).origin);
    this.#token = token;
  }

  override get callerHeaders(): Readonly<Record<string, string>> {
    return { authorization: `Bearer ${this.#token}` };
  }
}

/** The token of a set-up link, which travels in its fragment: `<origin>/setup#<token>`. */
export function setupTokenOf(link: string): string {
  const token = new URL(link).hash.slice(1);
  if (token === "") throw new Error(`${link} is not a set-up link: it has no #token`);
  return token;
}
