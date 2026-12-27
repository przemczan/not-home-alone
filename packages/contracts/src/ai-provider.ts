import { z } from "zod";
import { defineRoute, noContent } from "./route.ts";

/**
 * The AI provider's two kinds (docs/integrations/ai-provider.md#connecting-one): any service that
 * speaks OpenAI's Chat Completions, a local model included, and Claude.
 */
export const aiProviderKinds = ["openai-compatible", "claude"] as const;
export type AiProviderKind = (typeof aiProviderKinds)[number];

/** The modules "Just say it" suggests for; the admin can switch each off. */
export const aiProviderModules = ["calendar", "shopping-list", "tasks"] as const;
export type AiProviderModule = (typeof aiProviderModules)[number];

/** Why a call to the provider failed, which only an admin is told. */
export const aiProviderFailures = [
  "address-not-allowed",
  "unreachable",
  "timed-out",
  "busy",
  "key-refused",
  "key-unreadable",
  "no-credit",
  "not-found",
  "request-refused",
  "answer-not-usable",
] as const;
export type AiProviderFailure = (typeof aiProviderFailures)[number];

/** The failures that last until an admin does something. */
export const aiProviderAdminReasons = [
  "address-not-allowed",
  "key-refused",
  "key-unreadable",
  "no-credit",
  "not-found",
  "request-refused",
] as const satisfies readonly AiProviderFailure[];
export type AiProviderAdminReason = (typeof aiProviderAdminReasons)[number];

export const AI_PROVIDER_ADDRESS_MAX_LENGTH = 500;
export const AI_PROVIDER_KEY_MAX_LENGTH = 1000;
export const AI_PROVIDER_MODEL_MAX_LENGTH = 200;

const kindSchema = z
  .enum(aiProviderKinds)
  .describe("An OpenAI-compatible service, such as a local model, or Claude.");

/** The base address without a trailing slash, as the calls add their path to it. */
const addressSchema = z
  .string()
  .trim()
  .max(AI_PROVIDER_ADDRESS_MAX_LENGTH)
  .refine(isServiceAddress, {
    message: "Expected an http:// or https:// address with no username, query or fragment.",
  })
  .transform((address) => new URL(address).href.replace(/\/+$/, ""))
  .nullable()
  .describe(
    "An OpenAI-compatible service's base address, such as `http://192.168.1.20:11434/v1`; null for Claude, whose address is fixed.",
  );

const homeNetworkSchema = z
  .boolean()
  .describe(
    "Whether the address is in the home network or on the server's own machine: only there is `http://` allowed, and with this on, nothing outside it is reached. False for Claude.",
  );

const modelSchema = z
  .string()
  .trim()
  .min(1)
  .max(AI_PROVIDER_MODEL_MAX_LENGTH)
  .describe("The model's id, as the provider names it.");

const keyChangeSchema = z
  .string()
  .trim()
  .min(1)
  .max(AI_PROVIDER_KEY_MAX_LENGTH)
  .regex(/^[\x21-\x7e]+$/, "Expected letters, digits and signs, with no spaces.")
  .nullable()
  .optional()
  .describe(
    "The provider's key: left out for the saved one, which is only kept for the same kind and address; null for none.",
  );

const useFields = {
  on: z.boolean().describe('Whether "Just say it" may use the provider.'),
  modules: z
    .array(z.enum(aiProviderModules))
    .refine((modules) => new Set(modules).size === modules.length, {
      message: "A module is named twice.",
    })
    .describe("The modules it may suggest something for."),
  childrenMayUse: z.boolean().describe('Whether Children may use "Just say it".'),
};

export const aiProviderSchema = z
  .strictObject({
    kind: kindSchema,
    address: z
      .string()
      .nullable()
      .describe("An OpenAI-compatible service's base address; null for Claude."),
    homeNetwork: homeNetworkSchema,
    keySet: z.boolean().describe("Whether a key is saved; the key itself is never answered."),
    model: z.string().describe("The model's id, as the provider names it."),
    ...useFields,
    tested: z
      .boolean()
      .describe("Whether a test of this connection passed, which turning it on needs."),
    needsAdmin: z
      .strictObject({
        reason: z.enum(aiProviderAdminReasons).describe("Why calls fail."),
        since: z.iso.datetime().describe("When the first of them failed."),
      })
      .nullable()
      .describe("Set while calls fail until an admin does something; null otherwise."),
  })
  .describe("The family's AI provider, never its key.");
export type AiProvider = z.infer<typeof aiProviderSchema>;

export const aiProviderSettingsSchema = z
  .strictObject({
    provider: aiProviderSchema
      .nullable()
      .describe("The AI provider; null until an admin connects one."),
  })
  .describe("The AI provider's settings.");
export type AiProviderSettings = z.infer<typeof aiProviderSettingsSchema>;

const connectionFields = {
  kind: kindSchema,
  address: addressSchema,
  homeNetwork: homeNetworkSchema,
  key: keyChangeSchema,
};

/** Claude has a fixed address, on the public internet; any other service needs one. */
function hasItsKindsAddress(connection: {
  readonly kind: AiProviderKind;
  readonly address: string | null;
  readonly homeNetwork: boolean;
}): boolean {
  return connection.kind === "claude"
    ? connection.address === null && !connection.homeNetwork
    : connection.address !== null &&
        (connection.homeNetwork || connection.address.startsWith("https://"));
}

const addressRule = {
  message:
    "Claude takes no address and no home network; another service needs an address, https:// unless it is in the home network.",
  path: ["address"],
};

export const aiProviderChangeSchema = z
  .strictObject({ ...connectionFields, model: modelSchema, ...useFields })
  .refine(hasItsKindsAddress, addressRule)
  .describe("The AI provider to connect, or its changed settings.");
export type AiProviderChange = z.infer<typeof aiProviderChangeSchema>;

export const aiProviderTestSchema = z
  .strictObject({ ...connectionFields, model: modelSchema })
  .refine(hasItsKindsAddress, addressRule)
  .describe("The connection to test, saved or not.");
export type AiProviderTest = z.infer<typeof aiProviderTestSchema>;

export const aiProviderConnectionSchema = z
  .strictObject(connectionFields)
  .refine(hasItsKindsAddress, addressRule)
  .describe("The connection to list the models of, saved or not.");
export type AiProviderConnection = z.infer<typeof aiProviderConnectionSchema>;

const failureSchema = z
  .enum(aiProviderFailures)
  .nullable()
  .describe("What is wrong; null if nothing.");

export const aiProviderTestResultSchema = z
  .strictObject({
    passed: z.boolean().describe("Whether a usable answer came."),
    milliseconds: z.int().min(0).describe("How long the last request took."),
    failure: failureSchema,
  })
  .describe("How the test went.");
export type AiProviderTestResult = z.infer<typeof aiProviderTestResultSchema>;

export const aiProviderModelsSchema = z
  .strictObject({
    models: z
      .array(
        z
          .strictObject({
            id: z.string().describe("The model's id."),
            name: z.string().describe("The model's name, or its id when it has none."),
          })
          .describe("One model."),
      )
      .describe("The provider's models, in its order; empty when it lists none."),
    failure: failureSchema,
  })
  .describe("The models the provider lists.");
export type AiProviderModels = z.infer<typeof aiProviderModelsSchema>;

function isServiceAddress(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, username, password } = new URL(address);
  return (
    (protocol === "https:" || protocol === "http:") &&
    username === "" &&
    password === "" &&
    !/[?#]/.test(address)
  );
}

/** Settings › Integrations › AI provider (docs/integrations/ai-provider.md). */
export const aiProviderRoutes = {
  getAiProvider: defineRoute({
    method: "get",
    path: "/api/v1/integrations/ai-provider",
    operationId: "getAiProvider",
    description: "Answers the family's AI provider, never its key. Admins only.",
    access: "admin",
    responses: { 200: aiProviderSettingsSchema },
  }),
  changeAiProvider: defineRoute({
    method: "put",
    path: "/api/v1/integrations/ai-provider",
    operationId: "changeAiProvider",
    description:
      "Connects an AI provider or changes its settings. Turning it on needs a passed test of the same connection, else `ai-provider-not-tested`. A key is never kept for another kind or address. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: aiProviderChangeSchema },
    responses: { 200: aiProviderSettingsSchema.describe("The settings as they are now.") },
  }),
  removeAiProvider: defineRoute({
    method: "delete",
    path: "/api/v1/integrations/ai-provider",
    operationId: "removeAiProvider",
    description:
      "Removes the AI provider and its key; does nothing when there is none. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    responses: { 204: noContent("There is no AI provider now.") },
  }),
  testAiProvider: defineRoute({
    method: "post",
    path: "/api/v1/integrations/ai-provider/test",
    operationId: "testAiProvider",
    description:
      'Sends the made-up sentence "buy milk" to the connection and answers whether a usable answer came, or what is wrong. It saves no settings. At most 10 a minute per admin, with the model lists. Admins only, with a recent sign-in.',
    access: "admin",
    recentSignIn: true,
    request: { body: aiProviderTestSchema },
    responses: { 200: aiProviderTestResultSchema },
  }),
  listAiProviderModels: defineRoute({
    method: "post",
    path: "/api/v1/integrations/ai-provider/models",
    operationId: "listAiProviderModels",
    description:
      "Lists the models of the connection. At most 10 a minute per admin, with the tests. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: aiProviderConnectionSchema },
    responses: { 200: aiProviderModelsSchema },
  }),
} as const;
