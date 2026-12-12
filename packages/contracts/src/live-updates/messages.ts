import { z } from "zod";
import { eventTypeSchema, liveEventSchema } from "./events.ts";

/** Where the live-updates WebSocket opens. It isn't in the route table: it is no REST route. */
export const EVENTS_PATH = "/api/v1/events";

/** The server closes a socket with this code when its session ended, such as on sign-out. */
export const SESSION_ENDED_CLOSE_CODE = 4401;

/** The most event types one subscription may name. */
export const SUBSCRIBE_EVENTS_MAX = 200;

const streamIdSchema = z.uuid().describe("The stream's id, made anew at every server start.");

/**
 * Subscribes to event types, replacing the socket's earlier subscription. A reconnecting client
 * sends where it stopped, to get the events it missed.
 */
export const subscribeMessageSchema = z.strictObject({
  type: z.literal("subscribe"),
  events: z.array(eventTypeSchema).max(SUBSCRIBE_EVENTS_MAX),
  resume: z
    .strictObject({
      streamId: streamIdSchema,
      sequence: z.int().min(0).describe("The last sequence the client saw in that stream."),
    })
    .optional(),
});

export const clientMessageSchema = z.discriminatedUnion("type", [subscribeMessageSchema]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

/**
 * How a subscriber catches up: `none` without a resume, `replayed` when the missed events follow,
 * `refetch-all` when they can't (another stream, or no longer in the buffer).
 */
export const catchUps = ["none", "replayed", "refetch-all"] as const;
export type CatchUp = (typeof catchUps)[number];

export const subscribedMessageSchema = z.strictObject({
  type: z.literal("subscribed"),
  streamId: streamIdSchema,
  sequence: z
    .int()
    .min(0)
    .describe("The stream's last sequence now; any replayed event comes next, then live ones."),
  events: z.array(eventTypeSchema),
  catchUp: z.enum(catchUps),
});

export const eventMessageSchema = z.strictObject({
  type: z.literal("event"),
  event: liveEventSchema,
});

export const refusedMessageSchema = z.strictObject({
  type: z.literal("refused"),
  reason: z.string(),
});

export const serverMessageSchema = z.discriminatedUnion("type", [
  subscribedMessageSchema,
  eventMessageSchema,
  refusedMessageSchema,
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;
