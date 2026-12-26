import type { z } from "zod";
import type { ItemMadeThrough, ModuleMemberHolder } from "./module-definition.ts";

/** Who wrote a text an assistant reads (docs/integrations/assistants.md#text-from-outside). */
export type TextWriter =
  | {
      readonly kind: "member";
      readonly memberId: string;
      /** What the item was made through: a connection's text is the connection's, not the member's. */
      readonly madeThrough?: ItemMadeThrough | undefined;
    }
  /** An integration session, such as Home Assistant. */
  | { readonly kind: "connection"; readonly name: string }
  /** A stranger, such as whoever writes an outside calendar's events; `name` is the calendar's. */
  | { readonly kind: "outside"; readonly name: string };

/** The source beside a text the member didn't write; empty beside their own. */
export interface WrittenBy {
  readonly writtenBy?: "outside" | "member" | "connection";
  /** The calendar's, member's or connection's name; left out for a member who has left. */
  readonly writerName?: string;
}

/** What an assistant's action runs with: the member it acts as, and how its answer is written. */
export interface AssistantContext {
  readonly familyId: string;
  /** Never an admin, whoever the member is. */
  readonly member: ModuleMemberHolder;
  /** Whether the member ticked outside calendars, which strangers can write in. */
  readonly outsideCalendars: boolean;
  /**
   * Whether the assistant may see the module now. An item that links to another module's asks it
   * before it shows anything of that one, as the member may see more than their assistant.
   */
  readonly reaches: (moduleKey: string) => boolean;
  /**
   * How many items, from the first, the answer can use: an action with a long history needs to
   * read no more. One more than is shown, so the answer knows it was cut.
   */
  readonly itemsNeeded: number;
  /** The full address of a path of the web app, such as `/tasks/<id>`. */
  link(path: string): string;
  /** Spread into the object that holds the text. */
  writtenBy(writer: TextWriter): WrittenBy;
  /** A stranger's text, cut and without invisible characters: every outside field goes through it. */
  readonly outsideText: (text: string) => string;
}

/**
 * What an action answers. The platform cuts `items` or `text` to size and says how to go on, so a
 * module gives them whole; `fields` are never cut, so they hold nothing long.
 */
export interface AssistantAnswer {
  readonly fields?: Readonly<Record<string, unknown>>;
  /** Alone, without `text`. */
  readonly items?: readonly Readonly<Record<string, unknown>>[];
  /** An item's own long text, such as a note's; alone, without `items`. */
  readonly text?: string;
}

/**
 * What an action does, for its labels and for repeats: `adds` is recognised when a client sends it
 * again, so its answer holds ids and links and none of the text. There is none for deleting: no
 * action does, or amounts to it (docs/integrations/decisions/0003-assistant-actions.md).
 */
export type AssistantActionEffect = "reads" | "adds" | "completes" | "changes";

/** One of a module's actions for assistants, made with {@link assistantAction}. */
export interface AssistantAction {
  /** Snake case and unique among all actions, such as `add_task`. */
  readonly name: string;
  readonly title: string;
  /** For the assistant, in English; never holds a text of the family's. */
  readonly description: string;
  /** Strict, so a field the action doesn't take is refused rather than dropped. */
  readonly input: z.ZodObject;
  /** The member's permission on the module without which the action isn't even listed. */
  readonly needs: "view" | "edit";
  readonly effect: AssistantActionEffect;
  /** Throws the module's own problem for what its rules refuse, which the assistant is told. */
  run(
    context: AssistantContext,
    input: Readonly<Record<string, unknown>>,
  ): AssistantAnswer | Promise<AssistantAnswer>;
}

/** Types an action's `run` from its input. */
export function assistantAction<const Input extends z.ZodObject>(
  action: Omit<AssistantAction, "input" | "run"> & {
    readonly input: Input;
    run(
      context: AssistantContext,
      input: z.output<Input>,
    ): AssistantAnswer | Promise<AssistantAnswer>;
  },
): AssistantAction {
  return action;
}

/** What a change answers with: each field it changed, its old value beside the new. */
export function oldAndNew(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): Readonly<Record<string, { readonly was: unknown; readonly now: unknown }>> {
  return Object.fromEntries(
    Object.keys(after)
      .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
      .map((field) => [field, { was: before[field] ?? null, now: after[field] ?? null }]),
  );
}

/** Reads one item in full; undefined when it is gone or the member may not see it. */
export type AssistantItemReader = (
  context: AssistantContext,
  itemId: string,
) => AssistantAnswer | undefined | Promise<AssistantAnswer | undefined>;

/** What a module lets assistants do (docs/integrations/assistants.md#actions). */
export interface ModuleAssistantActions {
  readonly actions: readonly AssistantAction[];
  /** The kinds of item `read` opens, such as `task`, as the module's search names them. */
  readonly readers?: Readonly<Record<string, AssistantItemReader>>;
}
