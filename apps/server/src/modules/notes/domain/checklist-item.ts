import { InvalidChecklistItem } from "./errors.ts";

/** docs/notes/spec.md, Editing at the same time: a note's checklist and its items. */
export const CHECKLIST_MAX_ITEMS = 200;
export const CHECKLIST_ITEM_TEXT_MAX_LENGTH = 200;
/** How deep an item may be indented, 0 for none; one level for now. */
export const CHECKLIST_MAX_INDENT = 1;

/** Who ticked an item, and when: both or neither, so one type holds the two. */
export interface Tick {
  readonly by: string;
  readonly at: Date;
}

/**
 * An item of a note's checklist, saved on its own, outside the note's version check, so ticks
 * never clash with a save of the note.
 */
export interface ChecklistItem {
  readonly id: string;
  readonly familyId: string;
  readonly noteId: string;
  /** Trimmed, 1 to 200 characters. */
  readonly text: string;
  /** 0 for none, up to {@link CHECKLIST_MAX_INDENT}. */
  readonly indent: number;
  /** 0 for the first; a checklist's items are numbered 0 to n-1. */
  readonly position: number;
  /** Null while the item isn't ticked. */
  readonly ticked: Tick | null;
  readonly addedBy: string;
  readonly addedAt: Date;
  /** Who changed its text, indent or place last, and when; a tick isn't a change. */
  readonly updatedBy: string;
  readonly updatedAt: Date;
}

/** An item after a change, and whether that changed it, so an unchanged one sends no event. */
export interface ChecklistItemChange {
  readonly item: ChecklistItem;
  readonly changed: boolean;
}

/** The text and indent to change on an item; one left out stays as it is. */
export interface ChecklistItemChanges {
  readonly text?: string | undefined;
  readonly indent?: number | undefined;
}

/** A new item, not ticked, its text and indent checked; its place is set by {@link insertAfter}. */
export function newChecklistItem(details: {
  readonly id: string;
  readonly familyId: string;
  readonly noteId: string;
  readonly text: string;
  readonly indent: number;
  readonly by: string;
  readonly at: Date;
}): ChecklistItem {
  return {
    id: details.id,
    familyId: details.familyId,
    noteId: details.noteId,
    text: checklistText(details.text),
    indent: checklistIndent(details.indent),
    position: 0,
    ticked: null,
    addedBy: details.by,
    addedAt: details.at,
    updatedBy: details.by,
    updatedAt: details.at,
  };
}

/**
 * A new note's checklist, its items in the order given and numbered 0 to n-1, each checked as
 * {@link newChecklistItem} checks it. Throws `InvalidChecklistItem` for more than
 * {@link CHECKLIST_MAX_ITEMS} items.
 */
export function newChecklist(details: {
  readonly familyId: string;
  readonly noteId: string;
  readonly items: readonly { readonly text: string; readonly indent: number }[];
  readonly newId: () => string;
  readonly by: string;
  readonly at: Date;
}): ChecklistItem[] {
  if (details.items.length > CHECKLIST_MAX_ITEMS) {
    throw new InvalidChecklistItem(`A checklist has at most ${String(CHECKLIST_MAX_ITEMS)} items.`);
  }
  return details.items.map((item, position) => ({
    ...newChecklistItem({
      id: details.newId(),
      familyId: details.familyId,
      noteId: details.noteId,
      text: item.text,
      indent: item.indent,
      by: details.by,
      at: details.at,
    }),
    position,
  }));
}

/** An item's text as stored: trimmed, 1 to 200 characters. */
export function checklistText(text: string): string {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed.length > CHECKLIST_ITEM_TEXT_MAX_LENGTH) {
    throw new InvalidChecklistItem(
      `A checklist item has 1 to ${String(CHECKLIST_ITEM_TEXT_MAX_LENGTH)} characters.`,
    );
  }
  return trimmed;
}

/** An item's indent: a whole number from 0 to {@link CHECKLIST_MAX_INDENT}. */
export function checklistIndent(indent: number): number {
  if (!Number.isInteger(indent) || indent < 0 || indent > CHECKLIST_MAX_INDENT) {
    throw new InvalidChecklistItem(
      `A checklist item's indent is 0 to ${String(CHECKLIST_MAX_INDENT)}.`,
    );
  }
  return indent;
}

/**
 * The item with its text, indent or both changed by `by`. A change that leaves both as they were
 * is reported unchanged, keeping who changed it last.
 */
export function changedItem(
  item: ChecklistItem,
  changes: ChecklistItemChanges,
  by: string,
  at: Date,
): ChecklistItemChange {
  const text = changes.text === undefined ? item.text : checklistText(changes.text);
  const indent = changes.indent === undefined ? item.indent : checklistIndent(changes.indent);
  if (text === item.text && indent === item.indent) return { item, changed: false };
  return { item: { ...item, text, indent, updatedBy: by, updatedAt: at }, changed: true };
}

/**
 * Ticks the item by `by`. A ticked item keeps who ticked it first, so two members ticking it at
 * once both see the first tick.
 */
export function tick(item: ChecklistItem, by: string, at: Date): ChecklistItemChange {
  if (item.ticked !== null) return { item, changed: false };
  return { item: { ...item, ticked: { by, at } }, changed: true };
}

/** Unticks the item; an item not ticked stays as it is. */
export function untick(item: ChecklistItem): ChecklistItemChange {
  if (item.ticked === null) return { item, changed: false };
  return { item: { ...item, ticked: null }, changed: true };
}

/**
 * The checklist with `item` added after the item `afterItemId`: first for null, last for
 * undefined; every item numbered 0 to n-1, the item added in its place. Throws
 * `InvalidChecklistItem` for a full checklist or an item to go after that isn't on it.
 */
export function insertAfter(
  items: readonly ChecklistItem[],
  item: ChecklistItem,
  afterItemId: string | null | undefined,
): { readonly items: ChecklistItem[]; readonly added: ChecklistItem } {
  if (items.length >= CHECKLIST_MAX_ITEMS) {
    throw new InvalidChecklistItem(`A checklist has at most ${String(CHECKLIST_MAX_ITEMS)} items.`);
  }
  const index = afterItemId === undefined ? items.length : indexAfter(items, afterItemId);
  const added = { ...item, position: index };
  return { items: numbered([...items.slice(0, index), added, ...items.slice(index)]), added };
}

/**
 * The checklist with the item `itemId` moved after the item `afterItemId`, or first for null, by
 * `by`; every item numbered 0 to n-1. A move to where the item is already is reported unchanged.
 * Throws `InvalidChecklistItem` for an item to go after that isn't on the checklist, or is the
 * item itself.
 */
export function moveAfter(
  items: readonly ChecklistItem[],
  itemId: string,
  afterItemId: string | null,
  by: string,
  at: Date,
): { readonly items: ChecklistItem[]; readonly moved: ChecklistItemChange } {
  const from = items.findIndex((each) => each.id === itemId);
  const item = items[from];
  if (item === undefined) throw new InvalidChecklistItem("The item isn't on the checklist.");
  if (afterItemId === itemId) throw new InvalidChecklistItem("An item can't go after itself.");
  const others = items.filter((each) => each.id !== itemId);
  const to = indexAfter(others, afterItemId);
  if (to === from) return { items: numbered(items), moved: { item, changed: false } };
  const moved = { ...item, position: to, updatedBy: by, updatedAt: at };
  return {
    items: numbered([...others.slice(0, to), moved, ...others.slice(to)]),
    moved: { item: moved, changed: true },
  };
}

/** The checklist without the item `itemId`, every item left numbered 0 to n-1. */
export function withoutItem(items: readonly ChecklistItem[], itemId: string): ChecklistItem[] {
  return numbered(items.filter((each) => each.id !== itemId));
}

/** Where an item goes after `afterItemId`: 0 for null. */
function indexAfter(items: readonly ChecklistItem[], afterItemId: string | null): number {
  if (afterItemId === null) return 0;
  const index = items.findIndex((each) => each.id === afterItemId);
  if (index === -1) {
    throw new InvalidChecklistItem("The item to go after isn't on the checklist.");
  }
  return index + 1;
}

function numbered(items: readonly ChecklistItem[]): ChecklistItem[] {
  return items.map((item, position) => (item.position === position ? item : { ...item, position }));
}
