import { z } from "zod";

/** docs/chat/spec.md, Polls: the question's length, the same as an event's title. */
export const POLL_QUESTION_MAX_LENGTH = 120;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 10;
/** docs/chat/spec.md, Polls: a text option's length, trimmed. */
export const POLL_OPTION_MAX_LENGTH = 80;

/** What a poll's options are, one kind a poll. */
export const pollKinds = ["text", "days", "days-with-times"] as const;
export type PollKind = (typeof pollKinds)[number];

const pollKindSchema = z
  .enum(pollKinds)
  .describe("What the options are: `text`, `days`, or `days-with-times`; one kind a poll.");

const severalSchema = z
  .boolean()
  .describe("Whether a member may choose several options; otherwise one.");

const optionValueSchema = z
  .string()
  .describe(
    "The option by the poll's kind: text of 1 to 80 characters; a day, `YYYY-MM-DD`; or a day with a time, `YYYY-MM-DDTHH:mm`, on the family's clock.",
  );

export const pollOptionIdSchema = z.uuid().describe("The option's id.");
const memberIdSchema = z.uuid();

export const chatPollSchema = z
  .strictObject({
    kind: pollKindSchema,
    several: severalSchema,
    options: z
      .array(
        z
          .strictObject({
            id: pollOptionIdSchema,
            value: optionValueSchema,
            memberIds: z
              .array(memberIdSchema)
              .describe(
                "Who voted for it, in the order they did; a removed member's id stays. Everyone who sees the message sees them.",
              ),
          })
          .describe("One option, with its votes."),
      )
      .describe("Its options: text in the order its author gave, days in time order."),
    closed: z
      .strictObject({
        by: memberIdSchema.describe("Who closed it."),
        at: z.iso.datetime().describe("When it was closed."),
      })
      .nullable()
      .describe("Its closing, after which it takes no votes; null while it is open."),
    can: z
      .strictObject({
        vote: z.boolean().describe("Whether the caller may vote in it now."),
        close: z.boolean().describe("Whether the caller may close it now."),
      })
      .describe("What the caller may do with the poll, worked out on the server."),
  })
  .describe("A message's poll.");

export type ChatPoll = z.infer<typeof chatPollSchema>;
export type ChatPollOption = ChatPoll["options"][number];

export const newPollSchema = z
  .strictObject({
    kind: pollKindSchema,
    several: severalSchema,
    options: z
      .array(optionValueSchema)
      .describe("2 to 10 different options, all of the poll's kind."),
  })
  .describe("A new poll; it never changes once posted.");

export type NewChatPoll = z.infer<typeof newPollSchema>;

export const pollVoteSchema = z
  .strictObject({
    optionIds: z
      .array(pollOptionIdSchema)
      .max(POLL_OPTIONS_MAX)
      .describe("Every option the caller chooses; empty takes their vote back."),
  })
  .describe("The caller's whole vote.");
