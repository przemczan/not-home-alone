// A member's view of the instance's HTTP API, as the web app calls it: the session cookie, the
// instance's Origin and the x-nha-request header (apps/server/src/platform/http/request-origin.ts).
// Every answer is checked against the route's schema in @nothomealone/contracts.
import { setTimeout as sleep } from "node:timers/promises";
import {
  accountsRoutes,
  shoppingListRoutes,
  type AddedMember,
  type Role,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListDetails,
  type SignedInSession,
} from "@nothomealone/contracts";
import type { z } from "zod";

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
}

function withParameter(path: string, name: string, value: string): string {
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

  /** The `Cookie` header this session sends, for the live-updates socket. */
  get cookieHeader(): string {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  async call<Answer extends z.ZodType>(call: Call<Answer>): Promise<z.output<Answer>> {
    const method = call.method.toUpperCase();
    const deadline = Date.now() + RATE_LIMIT_PATIENCE_MS;
    for (;;) {
      const response = await fetch(new URL(call.path, this.baseUrl), {
        method,
        headers: {
          origin: this.origin,
          "x-nha-request": "1",
          ...(this.#cookies.size > 0 ? { cookie: this.cookieHeader } : {}),
          ...(call.body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
      });
      this.#keepCookies(response.headers.getSetCookie());
      const text = await response.text();
      if (response.ok) {
        const json: unknown = JSON.parse(text);
        return call.answer.parse(json);
      }

      const retryAfterSeconds = Number(response.headers.get("retry-after") ?? "1");
      if (response.status === 429 && Date.now() + retryAfterSeconds * 1000 < deadline) {
        await sleep(retryAfterSeconds * 1000);
        continue;
      }
      throw new ApiError(
        response.status,
        `${method} ${call.path} answered ${String(response.status)}: ${text}`,
      );
    }
  }

  completeSetup(
    token: string,
    fields: {
      readonly username?: string;
      readonly displayName?: string;
      readonly password: string;
    },
  ): Promise<SignedInSession> {
    const route = accountsRoutes.completeSetup;
    return this.call({ ...route, answer: route.responses[200], body: { token, ...fields } });
  }

  signIn(username: string, password: string): Promise<SignedInSession> {
    const route = accountsRoutes.signIn;
    return this.call({ ...route, answer: route.responses[200], body: { username, password } });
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

/** The token of a set-up link, which travels in its fragment: `<origin>/setup#<token>`. */
export function setupTokenOf(link: string): string {
  const token = new URL(link).hash.slice(1);
  if (token === "") throw new Error(`${link} is not a set-up link: it has no #token`);
  return token;
}
