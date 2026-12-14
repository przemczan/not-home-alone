import {
  notesRoutes,
  problemTypes,
  type FolderColour,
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

/** Makes a private note owned by the member. */
export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: NoteContent) => callRoute(notesRoutes.createNote, { body: content }),
    onSuccess: () => refreshNotes(queryClient),
  });
}

/**
 * Saves a note's title and text. The note the server answers goes into the cache at once, so the
 * screen shows what was saved rather than the text before it while the note refetches.
 */
export function useSaveNote(noteId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: NoteContent) =>
      callRoute(notesRoutes.saveNote, { params: { noteId }, body: content }),
    onSuccess: (note) => rememberNote(queryClient, note),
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
