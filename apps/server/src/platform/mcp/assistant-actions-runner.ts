import { createHash } from "node:crypto";
import { z } from "zod";
import type { AssistantCaller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import type { Logger } from "../logger.ts";
import {
  assistantAction,
  type AssistantAction,
  type AssistantAnswer,
  type AssistantContext,
  type HandledRequests,
  type MadeThroughRecord,
  type ModuleMembers,
  type ModuleRegistry,
  type TextWriter,
  type WrittenBy,
} from "../modules/index.ts";
import { outsideText, shortened } from "./cut-text.ts";
import { ANSWER_MAX_ITEMS, sizedAnswer } from "./sized-answer.ts";

/** How long the same add through the same connection counts as sent again. */
const REPEATED_WITHIN_MS = 2 * 60 * 1000;

const FIND_MAX_ITEMS = 20;
const FOUND_TITLE_MAX_LENGTH = 200;
const FOUND_TEXT_MAX_LENGTH = 200;
const QUERY_MAX_LENGTH = 200;
const ITEM_ID_MAX_LENGTH = 300;

const startAtSchema = z
  .int()
  .min(0)
  .max(10_000_000)
  .optional()
  .describe("Where to go on in an answer that was cut: its nextStartAt.");

/** An add's answer as it was kept, for a repeat. */
const keptAnswerSchema = z.object({
  fields: z.record(z.string(), z.unknown()).exactOptional(),
  items: z.array(z.record(z.string(), z.unknown())).exactOptional(),
  text: z.string().exactOptional(),
});

export interface AssistantActionsDependencies {
  readonly registry: Pick<ModuleRegistry, "all" | "get">;
  readonly members: Pick<ModuleMembers, "find" | "list">;
  readonly madeThrough: Pick<MadeThroughRecord, "during">;
  readonly handledRequests: Pick<HandledRequests, "find" | "record">;
  /** The instance's address, which links start with. */
  readonly origin: string;
  readonly logger: Logger;
}

/** An action as one assistant may call it now. */
export interface OfferedAction {
  readonly action: AssistantAction;
  /** The action's input, with `startAt` on one whose answer can be cut. */
  readonly input: z.ZodObject;
  /** Never throws: what the assistant can't have is a refusal, and a fault is logged. */
  readonly call: (input: Readonly<Record<string, unknown>>) => Promise<ActionOutcome>;
}

export type ActionOutcome =
  { readonly answer: Readonly<Record<string, unknown>> } | { readonly refusal: string };

/**
 * What an assistant may do (docs/integrations/assistants.md#actions): the modules' own actions, and
 * `find`, `read` and `list_members` across them. Every call runs as the assistant's member, only in
 * modules it may reach at that moment, and what it writes is recorded as made through it.
 */
export class AssistantActions {
  readonly #dependencies: AssistantActionsDependencies;
  /** Adds still running, so the same one sent again meanwhile waits for the first. */
  readonly #adding = new Map<string, Promise<AssistantAnswer>>();

  constructor(dependencies: AssistantActionsDependencies) {
    this.#dependencies = dependencies;
  }

  /** The actions listed to the assistant: none whose module isn't ticked, is off or hidden. */
  offeredTo(caller: AssistantCaller): readonly OfferedAction[] {
    const actions = this.#dependencies.registry.all().flatMap(({ key, assistant }) => {
      const permission = caller.permissionFor(key);
      return (assistant?.actions ?? []).filter(
        ({ needs }) => permission === "edit" || permission === needs,
      );
    });
    return [...this.#acrossModules(caller), ...actions].map((action) => {
      const input =
        action.effect === "reads" ? action.input.extend({ startAt: startAtSchema }) : action.input;
      return { action, input, call: (asked) => this.#call(caller, action, asked) };
    });
  }

  #acrossModules(caller: AssistantCaller): readonly AssistantAction[] {
    const { registry, members } = this.#dependencies;
    const reachable = registry.all().filter(({ key }) => caller.permissionFor(key) !== "none");
    const searched = reachable.filter(({ search }) => search !== undefined).map(({ key }) => key);
    const kinds = reachable.flatMap(({ assistant }) => Object.keys(assistant?.readers ?? {}));
    return [
      ...(searched.length === 0 ? [] : [this.#find(searched)]),
      ...(kinds.length === 0 ? [] : [this.#read(kinds)]),
      assistantAction({
        name: "list_members",
        title: "List the family's members",
        description:
          "Each member's id, name and role, to give tasks to, invite to events and tell who wrote what.",
        input: z.strictObject({}),
        needs: "view",
        effect: "reads",
        run: ({ member }) => ({
          items: members.list().map(({ memberId, displayName, role }) => ({
            id: memberId,
            name: displayName,
            role,
            ...(memberId === member.memberId ? { you: true } : {}),
          })),
        }),
      }),
    ];
  }

  #find(moduleKeys: readonly string[]): AssistantAction {
    return assistantAction({
      name: "find",
      title: "Find items",
      description: `Finds items holding every one of the words, at most ${String(FIND_MAX_ITEMS)}: each one's kind, id, title, link and a short piece of its text. Use read to open one in full.`,
      input: z.strictObject({
        words: z.string().trim().min(1).max(QUERY_MAX_LENGTH).describe("The words to look for."),
        module: z.enum(moduleKeys).optional().describe("Only this part of NotHomeAlone."),
      }),
      needs: "view",
      effect: "reads",
      run: (context, { words, module }) => {
        const found = moduleKeys
          .filter((key) => module === undefined || key === module)
          .map(
            (key) =>
              this.#dependencies.registry.get(key)?.search?.find({
                familyId: context.familyId,
                member: context.member,
                query: words,
                limit: FIND_MAX_ITEMS + 1,
                outsideCalendars: context.outsideCalendars,
                reaches: context.reaches,
              }) ?? [],
          );
        // The best of each module first, so one with many matches doesn't crowd out the others.
        const inTurn = Array.from({ length: FIND_MAX_ITEMS + 1 }, (_, rank) =>
          found.flatMap((items) => items.slice(rank, rank + 1)),
        ).flat();
        const more = inTurn.length > FIND_MAX_ITEMS;
        return {
          fields: more ? { moreFound: "There are more matches. Use more or longer words." } : {},
          items: inTurn.slice(0, FIND_MAX_ITEMS).map((item) => {
            const clean = item.writer.kind === "outside" ? context.outsideText : asIs;
            return {
              kind: item.kind,
              id: item.itemId,
              title: shortened(clean(item.title), FOUND_TITLE_MAX_LENGTH),
              ...(item.text === ""
                ? {}
                : { text: shortened(clean(item.text), FOUND_TEXT_MAX_LENGTH) }),
              link: context.link(item.path),
              ...context.writtenBy(item.writer),
            };
          }),
        };
      },
    });
  }

  #read(kinds: readonly string[]): AssistantAction {
    return assistantAction({
      name: "read",
      title: "Read an item",
      description: "Opens one item in full, by the kind and id another action answered.",
      input: z.strictObject({
        kind: z.enum(kinds),
        id: z.string().min(1).max(ITEM_ID_MAX_LENGTH),
      }),
      needs: "view",
      effect: "reads",
      run: async (context, { kind, id }) => {
        const module = this.#dependencies.registry
          .all()
          .find(({ assistant }) => Object.hasOwn(assistant?.readers ?? {}, kind));
        const reader =
          module !== undefined && context.reaches(module.key)
            ? module.assistant?.readers?.[kind]
            : undefined;
        const answer = await reader?.(context, id);
        if (answer === undefined) throw new ActionRefused("There is no such item.");
        return answer;
      },
    });
  }

  async #call(
    caller: AssistantCaller,
    action: AssistantAction,
    asked: Readonly<Record<string, unknown>>,
  ): Promise<ActionOutcome> {
    const { startAt, input } = splitInput(action, asked);
    const context = this.#contextOf(caller, startAt);
    const run = async (): Promise<AssistantAnswer> =>
      this.#dependencies.madeThrough.during(caller.connectionId, () => action.run(context, input));
    try {
      const answer = await (action.effect === "adds"
        ? this.#addOnce(caller.connectionId, action.name, input, run)
        : run());
      return { answer: sizedAnswer(answer, startAt) };
    } catch (error) {
      if (error instanceof ActionRefused) return { refusal: error.message };
      if (error instanceof HttpProblem && error.status < 500) return { refusal: reasonOf(error) };
      this.#dependencies.logger.error(
        { err: error, action: action.name, connectionId: caller.connectionId },
        "An assistant's action failed",
      );
      return { refusal: "Something went wrong in NotHomeAlone. Nothing more is known." };
    }
  }

  /**
   * Clients send a call again when their connection breaks, so the same add within two minutes
   * answers what the first one did.
   */
  #addOnce(
    connectionId: string,
    operationId: string,
    input: unknown,
    add: () => Promise<AssistantAnswer>,
  ): Promise<AssistantAnswer> {
    const { handledRequests } = this.#dependencies;
    const key = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const request = { connectionId, operationId, key };
    const running = `${connectionId} ${operationId} ${key}`;
    const first = this.#adding.get(running);
    if (first !== undefined) return first;
    const handled = handledRequests.find(request, REPEATED_WITHIN_MS)?.result;
    if (typeof handled === "string") {
      return Promise.resolve(keptAnswerSchema.parse(JSON.parse(handled)));
    }
    const adding = add()
      .then((answer) => {
        handledRequests.record(request, JSON.stringify(answer));
        return answer;
      })
      .finally(() => this.#adding.delete(running));
    this.#adding.set(running, adding);
    return adding;
  }

  #contextOf(caller: AssistantCaller, startAt: number): AssistantContext {
    const { familyId, memberId, role, outsideCalendars } = caller;
    return {
      familyId,
      member: { memberId, role, isAdmin: false },
      outsideCalendars,
      reaches: (moduleKey) => caller.permissionFor(moduleKey) !== "none",
      itemsNeeded: startAt + ANSWER_MAX_ITEMS + 1,
      link: (path) => `${this.#dependencies.origin}${path}`,
      writtenBy: (writer) => this.#writtenBy(memberId, writer),
      outsideText,
    };
  }

  #writtenBy(ownMemberId: string, writer: TextWriter): WrittenBy {
    if (writer.kind === "outside") {
      return { writtenBy: "outside", writerName: outsideText(writer.name) };
    }
    if (writer.kind === "connection") return { writtenBy: "connection", writerName: writer.name };
    const isOwn = writer.memberId === ownMemberId;
    const { addedThrough, changedThrough } = writer.madeThrough ?? {};
    // A connection's change of another member's item leaves the words that member's.
    const connection = addedThrough ?? (isOwn ? changedThrough : undefined);
    if (connection !== undefined) return { writtenBy: "connection", writerName: connection.name };
    if (isOwn) return {};
    const name = this.#dependencies.members.find(writer.memberId)?.displayName;
    return { writtenBy: "member", ...(name === undefined ? {} : { writerName: name }) };
  }
}

/** What the platform's own actions refuse, as the assistant is told it. */
class ActionRefused extends Error {
  override readonly name = "ActionRefused";
}

function splitInput(
  { effect }: AssistantAction,
  asked: Readonly<Record<string, unknown>>,
): { readonly startAt: number; readonly input: Readonly<Record<string, unknown>> } {
  if (effect !== "reads") return { startAt: 0, input: asked };
  const { startAt, ...input } = asked;
  return { startAt: typeof startAt === "number" ? startAt : 0, input };
}

function reasonOf({ title, detail, reasons = [] }: HttpProblem): string {
  return [`${title}.`, ...(detail === undefined ? [] : [detail]), ...reasons].join(" ");
}

function asIs(text: string): string {
  return text;
}
