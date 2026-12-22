import {
  problemMediaType,
  SHOPPING_LIST_MODULE_KEY,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { expect } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory, RoleDefaults } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { shoppingListModule } from "../../index.ts";

// Helpers the shopping list's route tests share.

export interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

export interface ShoppingFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

/** Closes every family made since; a test file calls it after each test. */
export async function closeShoppingFamilies(): Promise<void> {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
}

/**
 * A family whose shopping list records what it publishes: the module is built with the platform's
 * port wrapped in a spy that keeps each event and passes it on. Other role defaults stand for a
 * family whose admins changed them.
 */
export async function shoppingFamily(roleDefaults?: RoleDefaults): Promise<ShoppingFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) => {
    const definition = shoppingListModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
    return roleDefaults === undefined ? definition : { ...definition, roleDefaults };
  };
  const others = instanceModules.filter((module) => module !== shoppingListModule);
  const family = await makeFamily({ modules: [...others, recording] });
  families.push(family);
  return { ...family, published };
}

export function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

export interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
  readonly headers?: Readonly<Record<string, string>>;
}

/** The `Idempotency-Key` header of a change sent with one, as an offline device sends it. */
function changeHeaders(changeId: string | undefined): Pick<Call, "headers"> {
  return changeId === undefined ? {} : { headers: { "idempotency-key": changeId } };
}

export const calls = {
  listLists: (): Call => ({ method: "GET", url: "/api/v1/shopping-list/lists" }),
  createList: (name: string, options: { readonly private?: boolean } = {}): Call => ({
    method: "POST",
    url: "/api/v1/shopping-list/lists",
    payload: { name, ...options },
  }),
  getList: (listId: string): Call => ({
    method: "GET",
    url: `/api/v1/shopping-list/lists/${listId}`,
  }),
  renameList: (listId: string, name: string): Call => ({
    method: "PATCH",
    url: `/api/v1/shopping-list/lists/${listId}`,
    payload: { name },
  }),
  addItem: (listId: string, name: string, fields: object = {}): Call => ({
    method: "POST",
    url: `/api/v1/shopping-list/lists/${listId}/items`,
    payload: { name, ...fields },
  }),
  addItems: (
    listId: string,
    names: readonly (string | { readonly id: string; readonly name: string })[],
  ): Call => ({
    method: "POST",
    url: `/api/v1/shopping-list/lists/${listId}/items/batch`,
    payload: { names },
  }),
  editItem: (itemId: string, changes: object, changeId?: string): Call => ({
    method: "PATCH",
    url: `/api/v1/shopping-list/items/${itemId}`,
    payload: changes,
    ...changeHeaders(changeId),
  }),
  deleteItem: (itemId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/items/${itemId}`,
  }),
  /** Clears the items named, or with none every bought item, as apps before the ids send it. */
  clearBought: (listId: string, itemIds?: readonly string[]): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/lists/${listId}/bought-items`,
    ...(itemIds === undefined ? {} : { payload: { itemIds } }),
  }),
  getCategoryOrder: (): Call => ({ method: "GET", url: "/api/v1/shopping-list/category-order" }),
  changeCategoryOrder: (categories: readonly string[]): Call => ({
    method: "PUT",
    url: "/api/v1/shopping-list/category-order",
    payload: { categories },
  }),
  tick: (itemId: string, changeId?: string): Call => ({
    method: "PUT",
    url: `/api/v1/shopping-list/items/${itemId}/bought`,
    ...changeHeaders(changeId),
  }),
  untick: (itemId: string, changeId?: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/items/${itemId}/bought`,
    ...changeHeaders(changeId),
  }),
  share: (listId: string): Call => ({
    method: "PUT",
    url: `/api/v1/shopping-list/lists/${listId}/shared`,
  }),
  archive: (listId: string): Call => ({
    method: "PUT",
    url: `/api/v1/shopping-list/lists/${listId}/archived`,
  }),
  restore: (listId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/lists/${listId}/archived`,
  }),
  deleteList: (listId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/lists/${listId}`,
  }),
  pin: (listId: string): Call => ({
    method: "PUT",
    url: `/api/v1/shopping-list/lists/${listId}/pinned`,
  }),
  unpin: (listId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/lists/${listId}/pinned`,
  }),
  suggestions: (): Call => ({ method: "GET", url: "/api/v1/shopping-list/suggestions" }),
  removeHistoryEntry: (entryId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/history/${entryId}`,
  }),
  star: (name: string): Call => ({
    method: "PUT",
    url: "/api/v1/shopping-list/favourites",
    payload: { name },
  }),
  unstar: (favouriteId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/favourites/${favouriteId}`,
  }),
};

export async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, ...request.headers, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

export async function created<Body>(
  response: Promise<InjectResponse>,
  status = 201,
): Promise<Body> {
  const answered = await response;
  expect(answered.statusCode, answered.body).toBe(status);
  return answered.json<Body>();
}

export async function switchModule(
  family: Family,
  admin: SignedInTestMember,
  on: boolean,
): Promise<void> {
  const response = await family.app.inject({
    method: "PUT",
    url: `/api/v1/modules/${SHOPPING_LIST_MODULE_KEY}/switch`,
    headers: { ...apiHeaders, cookie: admin.cookie },
    payload: { on },
  });
  expect(response.statusCode, response.body).toBe(200);
}
