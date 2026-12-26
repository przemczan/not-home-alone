import {
  CHECKLIST_MAX_ITEMS,
  checklistItemTextSchema,
  noteIdSchema,
  noteTextSchema,
  noteTitleSchema,
  problemTypes,
} from "@nothomealone/contracts";
import { z } from "zod";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  assistantAction,
  type AssistantContext,
  type ItemsMadeThrough,
  type ModuleAssistantActions,
} from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { AddChecklistItem } from "../../application/add-checklist-item.ts";
import type { CreateNote } from "../../application/create-note.ts";
import type { GetNote } from "../../application/get-note.ts";
import type { ListChecklistItems } from "../../application/list-checklist-items.ts";
import type { ListFolders } from "../../application/list-folders.ts";
import { noteWriter } from "../../application/note-writer.ts";
import type { SaveNote } from "../../application/save-note.ts";
import type { ChecklistItem } from "../../domain/checklist-item.ts";
import { InvalidChecklistItem, NoteNotFound } from "../../domain/errors.ts";
import type { FiledNote } from "../../domain/filing.ts";
import { notePath } from "../../domain/note-path.ts";
import { answeringProblems } from "../http/problems.ts";

export interface NoteAssistantServices {
  readonly getNote: GetNote;
  readonly createNote: CreateNote;
  readonly saveNote: SaveNote;
  readonly addChecklistItem: AddChecklistItem;
  readonly listChecklistItems: ListChecklistItems;
  readonly listFolders: ListFolders;
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
}

const textSchema = noteTextSchema.regex(/\S/u, "Text can't be blank.");
const checklistSchema = z.array(checklistItemTextSchema).min(1).max(CHECKLIST_MAX_ITEMS);

/** What assistants may do with notes (docs/integrations/assistants.md#actions). */
export function noteAssistantActions(services: NoteAssistantServices): ModuleAssistantActions {
  return {
    actions: [
      assistantAction({
        name: "add_note",
        title: "Add a note",
        description:
          "Adds a private note, which only the member sees. It takes a title, Markdown text, checklist items, or several of these.",
        input: z.strictObject({
          title: noteTitleSchema.optional(),
          text: textSchema.optional(),
          checklist: checklistSchema.optional().describe("The checklist's items, in order."),
        }),
        needs: "edit",
        effect: "adds",
        run: (context, { title = "", text = "", checklist }) =>
          answeringProblems(() => {
            const { note } = services.createNote.execute(actorIn(context), {
              title,
              text,
              checklist: checklist?.map((item) => ({ text: item, indent: 0 })),
            });
            return { fields: { id: note.id, link: context.link(notePath(note.id)) } };
          }),
      }),
      assistantAction({
        name: "add_to_note",
        title: "Add to a note",
        description:
          "Adds Markdown text, checklist items or both at the end of a note. What the note holds stays as it is.",
        input: z.strictObject({
          id: noteIdSchema,
          text: textSchema.optional().describe("Added after the note's text, as a new paragraph."),
          checklist: checklistSchema.optional().describe("Items to add at the checklist's end."),
        }),
        needs: "edit",
        effect: "adds",
        run: (context, { id, text, checklist = [] }) =>
          answeringProblems(() => {
            if (text === undefined && checklist.length === 0) {
              throw new HttpProblem(400, problemTypes.validationFailed, {
                detail: "Give text or checklist items to add.",
              });
            }
            const actor = actorIn(context);
            // Read and saved without awaiting, so nothing else saves the note in between.
            const { note } = services.getNote.execute(actor, id);
            // Checked before anything is saved, so a full checklist refuses the whole call.
            const held = services.listChecklistItems.execute(actor, id).length;
            if (held + checklist.length > CHECKLIST_MAX_ITEMS) {
              throw new InvalidChecklistItem(
                `A checklist has at most ${String(CHECKLIST_MAX_ITEMS)} items.`,
              );
            }
            if (text !== undefined) {
              const content = { title: note.title, text: appended(note.text, text) };
              services.saveNote.execute(actor, id, content, note.version);
            }
            for (const item of checklist) {
              services.addChecklistItem.execute(actor, id, { text: item, indent: 0 });
            }
            return { fields: { id, link: context.link(notePath(id)) } };
          }),
      }),
    ],
    readers: {
      note: (context, noteId) => {
        const actor = actorIn(context);
        const found = seenNote(services.getNote, actor, noteId);
        if (found === undefined) return undefined;
        const { note, filing } = found;
        const items = services.listChecklistItems.execute(actor, noteId);
        const madeThrough = services.madeThrough.of([noteId]).get(noteId);
        const folder =
          filing.folderId === null
            ? undefined
            : services.listFolders.execute(actor).find(({ id }) => id === filing.folderId);
        // Items beside a text are written into it, as an answer holds only one of the two.
        const inText = note.text !== "" && items.length > 0;
        const fields = {
          id: note.id,
          title: note.title,
          ...(folder === undefined ? {} : { folder: folder.name }),
          ...(note.shared ? {} : { private: true }),
          ...(filing.archivedAt === null ? {} : { archived: true }),
          link: context.link(notePath(note.id)),
          ...context.writtenBy(
            noteWriter(note, inText ? items : [], context.member.memberId, madeThrough),
          ),
        };
        if (inText) return { fields, text: appended(note.text, items.map(lineOf).join("\n")) };
        if (note.text !== "") return { fields, text: note.text };
        return {
          fields,
          items: items.map((item) => ({
            text: item.text,
            ticked: item.ticked !== null,
            ...(item.indent > 0 ? { indent: item.indent } : {}),
            ...context.writtenBy({ kind: "member", memberId: item.updatedBy, madeThrough }),
          })),
        };
      },
    },
  };
}

/** `added` after `text` as a paragraph of its own, the text before it kept exactly. */
function appended(text: string, added: string): string {
  if (text === "") return added;
  const gap = text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  return `${text}${gap}${added}`;
}

function lineOf({ text, ticked, indent }: ChecklistItem): string {
  return `${"  ".repeat(indent)}- [${ticked === null ? " " : "x"}] ${text}`;
}

function seenNote(getNote: GetNote, actor: Actor, noteId: string): FiledNote | undefined {
  try {
    return getNote.execute(actor, noteId);
  } catch (error) {
    if (error instanceof NoteNotFound) return undefined;
    throw error;
  }
}

function actorIn({ familyId, member }: AssistantContext): Actor {
  return { familyId, ...member };
}
