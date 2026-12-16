import {
  notesRoutes,
  problemTypes,
  type ChecklistItem,
  type FolderColour,
  type NewNote,
  type Note,
  type NoteColour,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiProblem, callRoute } from "./client.ts";

// Every query of notes starts with the module's key, so the live-updates provider refetches them
// all when the module is switched or the member's permission on it changes.

/** Every list of notes, whichever folder or Archive it shows. */
export const notesQueryKey = ["notes", "list"] as const;

/** The member's own folders, with how many notes each holds. */
export const noteFoldersQueryKey = ["notes", "folders"] as const;

/** One note with its text. */
export function noteQueryKey(noteId: string) {
  return ["notes", "note", noteId] as const;
}

/** A note's checklist items: a key of their own, so a change to an item leaves the note alone. */
export function checklistQueryKey(noteId: string) {
  return ["notes", "checklist", noteId] as const;
}

/** A note's history, and each of its versions under it, so the history refetches them together. */
export function noteVersionsQueryKey(noteId: string) {
  return ["notes", "versions", noteId] as const;
}

/** One version of a note, with its text and checklist. */
export function noteVersionQueryKey(noteId: string, versionId: string) {
  return [...noteVersionsQueryKey(noteId), versionId] as const;
}

/**
 * Which of the member's notes a list shows: one of their folders, `"none"` for No folder or every
 * folder when left out; and their Archive, or the notes not archived.
 */
export interface NotesView {
  readonly folder?: string | undefined;
  readonly archived: boolean;
}

/** One list of notes, as a view shows it. */
export function notesViewQueryKey({ folder, archived }: NotesView) {
  return [...notesQueryKey, { folder: folder ?? null, archived }] as const;
}

/** How many times a failed load of the notes is tried again; the query client's own default. */
const NOTES_LOAD_RETRIES = 3;

/** The notes the member sees in a view, their pinned ones first, then last updated first. */
export function useNotes(view: NotesView) {
  return useQuery({
    queryKey: notesViewQueryKey(view),
    queryFn: () =>
      callRoute(notesRoutes.listNotes, {
        query: {
          ...(view.folder === undefined ? {} : { folder: view.folder }),
          archived: view.archived ? "true" : "false",
        },
      }),
    // A folder not found was deleted: trying again can't find it, and the notes screen says so at
    // once rather than after the retries, nor holds a folder's deletion while they run.
    retry: (failureCount, error) =>
      !(error instanceof ApiProblem && error.problem.type === problemTypes.notFound) &&
      failureCount < NOTES_LOAD_RETRIES,
  });
}

/** A note with its text; another member's private note is `not-found`. */
export function useNote(noteId: string) {
  return useQuery({
    queryKey: noteQueryKey(noteId),
    queryFn: () => callRoute(notesRoutes.getNote, { params: { noteId } }),
  });
}

/** The member's own folders, by name; no other member sees them. */
export function useNoteFolders() {
  return useQuery({
    queryKey: noteFoldersQueryKey,
    queryFn: () => callRoute(notesRoutes.listNoteFolders),
  });
}

/** A note's title and text, as the member wrote them. */
export interface NoteContent {
  readonly title: string;
  readonly text: string;
}

/** Makes a private note owned by the member, with its checklist items when the draft has any. */
export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (note: NewNote) => callRoute(notesRoutes.createNote, { body: note }),
    onSuccess: () => refreshNotes(queryClient),
  });
}

/** A note's title and text, with the version of the note the member's edit started from. */
export interface NoteSave extends NoteContent {
  readonly baseVersion: number;
}

/**
 * Saves a note's title and text. The note the server answers goes into the cache at once, so the
 * screen shows what was saved rather than the text before it while the note refetches. A save
 * refused as `note-saved-since` refetches the note before it fails, so the screen can show the
 * newer title and text beside the member's own.
 */
export function useSaveNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (save: NoteSave) =>
      callRoute(notesRoutes.saveNote, { params: { noteId }, body: save }),
    onSuccess: (note) => rememberNote(queryClient, note),
    onError: (error) =>
      error instanceof ApiProblem && error.problem.type === problemTypes.noteSavedSince
        ? queryClient.refetchQueries({ queryKey: noteQueryKey(noteId) })
        : undefined,
  });
}

/** Shares the member's own note with the family (true), or makes it private again (false). */
export function useShareNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (shared: boolean) =>
      callRoute(shared ? notesRoutes.shareNote : notesRoutes.makeNotePrivate, {
        params: { noteId },
      }),
    onSuccess: (note) => rememberNote(queryClient, note),
  });
}

/** Deletes a note for good; the list changes with it. */
export function useDeleteNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(notesRoutes.deleteNote, { params: { noteId } }),
    onSuccess: () => refreshNotes(queryClient),
  });
}

/** Sets the note's colour, the same for every member, or clears it (null); it needs edit. */
export function useRecolourNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (colour: NoteColour) =>
      callRoute(notesRoutes.recolourNote, { params: { noteId }, body: { colour } }),
    onSuccess: (note) => rememberNote(queryClient, note),
  });
}

/** Files the note in one of the member's own folders, or in No folder (null), for them alone. */
export function useFileNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (folderId: string | null) =>
      callRoute(notesRoutes.fileNote, { params: { noteId }, body: { folderId } }),
    onSuccess: (note) => rememberNote(queryClient, note),
  });
}

/** Pins the note (true) or unpins it (false), for the member alone. */
export function usePinNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pinned: boolean) =>
      callRoute(pinned ? notesRoutes.pinNote : notesRoutes.unpinNote, { params: { noteId } }),
    onSuccess: (note) => rememberNote(queryClient, note),
  });
}

/** Archives the note (true), which unpins it, or brings it back (false), for the member alone. */
export function useArchiveNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (archived: boolean) =>
      callRoute(archived ? notesRoutes.archiveNote : notesRoutes.unarchiveNote, {
        params: { noteId },
      }),
    onSuccess: (note) => rememberNote(queryClient, note),
  });
}

/** A folder's name and colour, as the member gives them. */
export interface FolderDetails {
  readonly name: string;
  readonly colour: FolderColour;
}

/** Makes a folder of the member's own. */
export function useMakeFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (details: FolderDetails) =>
      callRoute(notesRoutes.makeNoteFolder, { body: details }),
    onSuccess: () => refreshNotes(queryClient),
  });
}

/** Renames and recolours one of the member's folders. */
export function useChangeFolder(folderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (details: FolderDetails) =>
      callRoute(notesRoutes.changeNoteFolder, { params: { folderId }, body: details }),
    onSuccess: () => refreshNotes(queryClient),
  });
}

/** Deletes one of the member's folders; its notes move to No folder. */
export function useDeleteFolder(folderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(notesRoutes.deleteNoteFolder, { params: { folderId } }),
    onSuccess: () => refreshNotes(queryClient),
  });
}

/** A note's checklist, as the server answers it. */
interface Checklist {
  readonly items: ChecklistItem[];
}

/** A note's checklist items, in their order. */
export function useChecklist(noteId: string) {
  return useQuery({
    queryKey: checklistQueryKey(noteId),
    queryFn: (): Promise<Checklist> =>
      callRoute(notesRoutes.listChecklistItems, { params: { noteId } }),
  });
}

/** A new checklist item: its text, its indent and the item it goes after, null for the first. */
export interface NewChecklistItem {
  readonly text: string;
  readonly indent: number;
  /** Left out, the item goes last. */
  readonly afterItemId?: string | null;
}

/**
 * Adds an item to a note's checklist. It goes into the cached list at once, so the input that
 * follows it stands under it before the list refetches. Adds to one checklist are sent one after
 * another, so items typed quickly at its end keep the order they were typed in.
 */
export function useAddChecklistItem(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: `add-checklist-item-${noteId}` },
    mutationFn: (item: NewChecklistItem) =>
      callRoute(notesRoutes.addChecklistItem, { params: { noteId }, body: item }),
    onSuccess: (added, { afterItemId }) => {
      queryClient.setQueryData<Checklist>(checklistQueryKey(noteId), (list) => {
        if (list === undefined) return list;
        const at =
          afterItemId === undefined
            ? list.items.length
            : list.items.findIndex((item) => item.id === afterItemId) + 1;
        return { items: list.items.toSpliced(at, 0, added) };
      });
      return refreshChecklist(queryClient, noteId);
    },
  });
}

/** An item's new text, indent or both. */
export interface ChecklistItemChange {
  readonly itemId: string;
  readonly text?: string;
  readonly indent?: number;
}

/** Changes an item's text or indent. */
export function useChangeChecklistItem(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, ...change }: ChecklistItemChange) =>
      callRoute(notesRoutes.changeChecklistItem, { params: { itemId }, body: change }),
    onSuccess: (item) => rememberItem(queryClient, noteId, item),
  });
}

/** Ticks an item (true) or unticks it (false); the checkbox shows what the server answers. */
export function useTickChecklistItem(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, ticked }: { readonly itemId: string; readonly ticked: boolean }) =>
      callRoute(ticked ? notesRoutes.tickChecklistItem : notesRoutes.untickChecklistItem, {
        params: { itemId },
      }),
    onSuccess: (item) => rememberItem(queryClient, noteId, item),
  });
}

/** Moves an item after another one, or first (null); it settles once the list is refetched. */
export function useMoveChecklistItem(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      itemId,
      afterItemId,
    }: {
      readonly itemId: string;
      readonly afterItemId: string | null;
    }) => callRoute(notesRoutes.moveChecklistItem, { params: { itemId }, body: { afterItemId } }),
    onSuccess: () => refreshChecklist(queryClient, noteId),
  });
}

/** Deletes an item from its checklist. */
export function useDeleteChecklistItem(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      callRoute(notesRoutes.deleteChecklistItem, { params: { itemId } }),
    onSuccess: () => refreshChecklist(queryClient, noteId),
  });
}

/** A note's versions, newest first. */
export function useNoteVersions(noteId: string) {
  return useQuery({
    queryKey: noteVersionsQueryKey(noteId),
    queryFn: () => callRoute(notesRoutes.listNoteVersions, { params: { noteId } }),
  });
}

/** One version of a note; a version dropped from the history since is `not-found`. */
export function useNoteVersion(noteId: string, versionId: string) {
  return useQuery({
    queryKey: noteVersionQueryKey(noteId, versionId),
    queryFn: () => callRoute(notesRoutes.getNoteVersion, { params: { noteId, versionId } }),
    // A version not found was dropped: trying again can't find it, and the panel says so at once.
    retry: (failureCount, error) =>
      !(error instanceof ApiProblem && error.problem.type === problemTypes.notFound) &&
      failureCount < NOTES_LOAD_RETRIES,
  });
}

/**
 * Restores a version of a note. The note the server answers goes into the cache at once, and its
 * checklist, which the restore replaced, and its history, which the restore added to, refetch. A
 * version not found refetches the history, which no longer lists it.
 */
export function useRestoreNoteVersion(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId: string) =>
      callRoute(notesRoutes.restoreNoteVersion, { params: { noteId, versionId } }),
    onSuccess: (note) =>
      Promise.all([
        rememberNote(queryClient, note),
        refreshChecklist(queryClient, noteId),
        queryClient.invalidateQueries({ queryKey: noteVersionsQueryKey(noteId) }),
      ]),
    onError: (error) =>
      error instanceof ApiProblem && error.problem.type === problemTypes.notFound
        ? queryClient.invalidateQueries({ queryKey: noteVersionsQueryKey(noteId) })
        : undefined,
  });
}

/**
 * The lists and the folders, whose notes and counts a change to a note or a folder can make out of
 * date. A deleted note's own query is left alone: refetched, it would show the note as not found
 * before its screen leads back to the notes.
 */
function refreshNotes(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: notesQueryKey }),
    queryClient.invalidateQueries({ queryKey: noteFoldersQueryKey }),
  ]);
}

/** The note the server answered goes into the cache at once; the lists and folders refetch. */
function rememberNote(queryClient: ReturnType<typeof useQueryClient>, note: Note) {
  queryClient.setQueryData(noteQueryKey(note.id), note);
  return refreshNotes(queryClient);
}

/** The checklist, and the lists, whose cards count its items. */
function refreshChecklist(queryClient: ReturnType<typeof useQueryClient>, noteId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: checklistQueryKey(noteId) }),
    queryClient.invalidateQueries({ queryKey: notesQueryKey }),
  ]);
}

/** The item the server answered goes into the cached checklist at once; the lists refetch. */
function rememberItem(
  queryClient: ReturnType<typeof useQueryClient>,
  noteId: string,
  changed: ChecklistItem,
) {
  queryClient.setQueryData<Checklist>(checklistQueryKey(noteId), (list) =>
    list === undefined
      ? list
      : { items: list.items.map((item) => (item.id === changed.id ? changed : item)) },
  );
  return refreshChecklist(queryClient, noteId);
}
