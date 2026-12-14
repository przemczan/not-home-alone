import { notesRoutes, type Note } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/**
 * Every query of notes starts with the module's key, so the live-updates provider refetches them
 * all when the module is switched or the member's permission on it changes.
 */
export const notesQueryKey = ["notes", "list"] as const;

/** One note with its text. */
export function noteQueryKey(noteId: string) {
  return ["notes", "note", noteId] as const;
}

/** The member's own notes and the family's shared ones, last updated first. */
export function useNotes() {
  return useQuery({
    queryKey: notesQueryKey,
    queryFn: () => callRoute(notesRoutes.listNotes),
  });
}

/** A note with its text; another member's private note is `not-found`. */
export function useNote(noteId: string) {
  return useQuery({
    queryKey: noteQueryKey(noteId),
    queryFn: () => callRoute(notesRoutes.getNote, { params: { noteId } }),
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesQueryKey }),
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesQueryKey }),
  });
}

function rememberNote(queryClient: ReturnType<typeof useQueryClient>, note: Note) {
  queryClient.setQueryData(noteQueryKey(note.id), note);
  return queryClient.invalidateQueries({ queryKey: notesQueryKey });
}
