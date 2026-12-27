import { z } from "zod";
import { eventLocalTimeSchema, eventPlaceSchema, eventTitleSchema } from "./calendar/routes.ts";
import { timeZoneSchema } from "./family-settings.ts";
import { defineRoute } from "./route.ts";
import { itemNameSchema, quantitySchema, unitKeySchema } from "./shopping-list/routes.ts";
import { dueDateSchema, dueTimeSchema, taskTitleSchema } from "./tasks/routes.ts";

export const SENTENCE_MAX_LENGTH = 500;
export const SUGGESTIONS_MAX = 10;

/** What "Just say it" can suggest (docs/integrations/ai-provider.md#just-say-it). */
export const suggestionKinds = ["event", "shopping-item", "task"] as const;
export type SuggestionKind = (typeof suggestionKinds)[number];

/** Who a sentence goes to, for the note beside the field. */
export const sentenceReceivers = ["claude", "openai", "home-network", "other"] as const;
export type SentenceReceiver = (typeof sentenceReceivers)[number];

const sentToSchema = z.strictObject({
  receiver: z
    .enum(sentenceReceivers)
    .describe("Claude, OpenAI, a model in the home network, or another service."),
  host: z.string().nullable().describe("Another service's host; null for the others."),
});
export type SentTo = z.infer<typeof sentToSchema>;

export const justSayItSchema = z
  .strictObject({
    available: z
      .boolean()
      .describe("Whether the caller may use it now: a provider is on and `kinds` isn't empty."),
    kinds: z
      .array(z.enum(suggestionKinds))
      .describe("What may be suggested to the caller: only what they may add."),
    sentTo: sentToSchema
      .nullable()
      .describe("Who a sentence is sent to; null while it isn't available."),
    needsAdmin: z.boolean().describe("Whether calls fail until an admin does something."),
  })
  .describe('Whether the caller may use "Just say it".');
export type JustSayIt = z.infer<typeof justSayItSchema>;

export const sentenceSchema = z
  .strictObject({
    sentence: z
      .string()
      .trim()
      .min(1)
      .max(SENTENCE_MAX_LENGTH)
      .describe("What the member typed, 1–500 characters once trimmed."),
    // Described apart from the answer's own, for the same reason as a suggested quantity below.
    sentTo: sentToSchema.describe(
      "Who the member was told reads the sentence, as `GET /just-say-it` answered it.",
    ),
  })
  .describe("The sentence to find suggestions in, and who the member lets read it.");
export type Sentence = z.infer<typeof sentenceSchema>;

const suggestedPersonSchema = z
  .strictObject({
    name: z.string().describe("The name as the provider read it."),
    memberId: z
      .uuid()
      .nullable()
      .describe(
        "The member it names; null when none or more than one does, for the caller to pick.",
      ),
  })
  .describe("Someone the sentence names.");
export type SuggestedPerson = z.infer<typeof suggestedPersonSchema>;

export const suggestionSchema = z
  .discriminatedUnion("kind", [
    z
      .strictObject({
        kind: z.literal("event").describe("An event."),
        title: eventTitleSchema,
        place: eventPlaceSchema,
        allDay: z.boolean().describe("Whether the event takes whole days."),
        start: eventLocalTimeSchema.describe(
          "When it starts, as `POST /calendar/events` takes it.",
        ),
        end: eventLocalTimeSchema.describe("When it ends; for an all-day event its last day."),
        timeZone: timeZoneSchema
          .nullable()
          .describe("The caller's time zone, which the times are in; null for an all-day event."),
        people: z
          .array(suggestedPersonSchema)
          .describe("Who takes part, as the sentence names them."),
      })
      .describe("An event to add to the calendar."),
    z
      .strictObject({
        kind: z.literal("shopping-item").describe("A shopping item."),
        name: itemNameSchema,
        // Described apart from an item's own quantity: the mobile app's generator makes schemas
        // equal to a nullable one nullable too.
        quantity: quantitySchema
          .describe("How much the sentence says to buy.")
          .nullable()
          .describe("How much to buy; null when not said."),
        unit: unitKeySchema.nullable().describe("The quantity's unit; null for none."),
      })
      .describe("An item to add to a shopping list, which the caller picks."),
    z
      .strictObject({
        kind: z.literal("task").describe("A task."),
        title: taskTitleSchema,
        dueDate: dueDateSchema.nullable().describe("The day it is due, on the family's clock."),
        dueTime: dueTimeSchema
          .nullable()
          .describe("The time it is due, on the family's clock; null for none."),
        person: suggestedPersonSchema.nullable().describe("Who it is for; null for anyone."),
      })
      .describe("A task to add."),
  ])
  .describe("One thing the caller may add, change or leave out.");
export type Suggestion = z.infer<typeof suggestionSchema>;
export type EventSuggestion = Extract<Suggestion, { kind: "event" }>;
export type ShoppingItemSuggestion = Extract<Suggestion, { kind: "shopping-item" }>;
export type TaskSuggestion = Extract<Suggestion, { kind: "task" }>;

export const suggestionsSchema = z
  .strictObject({
    suggestions: z
      .array(suggestionSchema)
      .max(SUGGESTIONS_MAX)
      .describe("At most 10, in the sentence's order; empty when nothing to add was found."),
  })
  .describe("What the sentence suggests adding. Nothing was added.");
export type Suggestions = z.infer<typeof suggestionsSchema>;

/** "Just say it" (docs/integrations/ai-provider.md#just-say-it). */
export const justSayItRoutes = {
  getJustSayIt: defineRoute({
    method: "get",
    path: "/api/v1/just-say-it",
    operationId: "getJustSayIt",
    description:
      'Answers whether the caller may use "Just say it" now, what it may suggest to them and who a sentence is sent to.',
    access: "member",
    responses: { 200: justSayItSchema },
  }),
  suggestFromSentence: defineRoute({
    method: "post",
    path: "/api/v1/just-say-it",
    operationId: "suggestFromSentence",
    description:
      "Sends the sentence to the AI provider and answers what it suggests adding; it adds nothing and keeps nothing. It sends nothing and fails with `ai-provider-changed` once the sentence would go to someone other than `sentTo`. Also fails with `ai-provider-off`, `ai-provider-not-answering`, `ai-provider-needs-admin` or `ai-answer-not-usable`. At most 30 an hour per member, one at a time.",
    access: "member",
    request: { body: sentenceSchema },
    responses: { 200: suggestionsSchema },
  }),
} as const;
