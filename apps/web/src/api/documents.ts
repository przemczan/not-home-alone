import {
  DOCUMENTS_MODULE_KEY,
  documentsRoutes,
  type DocumentCategory,
  type DocumentEdit,
  type DocumentRemindersChange,
  type DocumentRenewal,
  type DocumentSharingChange,
  problemTypes,
  type FamilyDocument,
  type NewDocument,
} from "@nothomealone/contracts";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiProblem, callRoute } from "./client.ts";

/**
 * Every list of documents, whatever it is narrowed to. Every query of documents starts with the
 * module's key, so the live-updates provider refetches them all when the module is switched or the
 * member's permission on it changes.
 */
export const documentsListQueryKey = [DOCUMENTS_MODULE_KEY, "list"] as const;

/** What the Today card lists. */
export const documentsExpiringSoonQueryKey = [DOCUMENTS_MODULE_KEY, "expiring-soon"] as const;

/** The members with view or edit on Documents. */
export const documentMembersQueryKey = [DOCUMENTS_MODULE_KEY, "members"] as const;

/** One document, with its files, who sees it, its reminders and its history. */
export function documentQueryKey(documentId: string) {
  return [DOCUMENTS_MODULE_KEY, "document", documentId] as const;
}

/** What the list is narrowed to. */
export interface DocumentsFilter {
  /** Trimmed; empty for none. */
  readonly query: string;
  readonly category: DocumentCategory | undefined;
}

/** The documents the member sees by what expires next; the last ones stay while a search runs. */
export function useDocuments({ query, category }: DocumentsFilter) {
  return useQuery({
    queryKey: [...documentsListQueryKey, query, category ?? "every"],
    queryFn: () =>
      callRoute(documentsRoutes.listDocuments, {
        query: {
          ...(query === "" ? {} : { query }),
          ...(category === undefined ? {} : { category }),
        },
      }),
    placeholderData: keepPreviousData,
  });
}

/**
 * The first documents that expire soon or expired lately, with how many there are. It is asked
 * again on another `today`, as the server picks them by the day in the member's time zone.
 */
export function useDocumentsExpiringSoon(today: string) {
  return useQuery({
    queryKey: [...documentsExpiringSoonQueryKey, today],
    queryFn: () => callRoute(documentsRoutes.listDocumentsExpiringSoon),
    placeholderData: keepPreviousData,
  });
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiProblem && error.problem.type === problemTypes.notFound;
}

export function useDocument(documentId: string) {
  return useQuery({
    queryKey: documentQueryKey(documentId),
    queryFn: () => callRoute(documentsRoutes.getDocument, { params: { documentId } }),
    // Hidden or deleted, asking again only keeps it on the screen for longer.
    retry: (failureCount, error) => !isNotFound(error) && failureCount < 3,
  });
}

/** Whom an owner can choose, and who of the members chosen or reminded can see a document now. */
export function useDocumentMembers() {
  return useQuery({
    queryKey: documentMembersQueryKey,
    queryFn: () => callRoute(documentsRoutes.listDocumentMembers),
  });
}

/** Adds a document of the member's from their finished uploads; only they see it until it is shared. */
export function useAddDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (document: NewDocument) =>
      callRoute(documentsRoutes.addDocument, { body: document }),
    onSuccess: (added) => rememberDocument(queryClient, added),
  });
}

/** Saves a document's title, category, note, date and files. */
export function useSaveDocument(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (edit: DocumentEdit) =>
      callRoute(documentsRoutes.saveDocument, { params: { documentId }, body: edit }),
    onSuccess: (saved) => rememberDocument(queryClient, saved),
  });
}

/** Replaces a document's date and files, keeping the old ones in its history. */
export function useRenewDocument(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (renewal: DocumentRenewal) =>
      callRoute(documentsRoutes.renewDocument, { params: { documentId }, body: renewal }),
    onSuccess: (renewed) => rememberDocument(queryClient, renewed),
  });
}

/** Changes who sees a document. */
export function useShareDocument(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: DocumentSharingChange) =>
      callRoute(documentsRoutes.shareDocument, { params: { documentId }, body: change }),
    onSuccess: (shared) => {
      const remembered = rememberDocument(queryClient, shared);
      // Whoever stands in for a removed owner may have left themselves out, and this answer is the
      // last they see of it: asked again, the page finds it gone.
      void queryClient.invalidateQueries({ queryKey: documentQueryKey(documentId) });
      return remembered;
    },
  });
}

/** Changes when a document reminds, and whom besides its owner. */
export function useChangeDocumentReminders(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: DocumentRemindersChange) =>
      callRoute(documentsRoutes.changeDocumentReminders, { params: { documentId }, body: change }),
    onSuccess: (changed) => rememberDocument(queryClient, changed),
  });
}

/**
 * Deletes a document with its history and files. The document's own query is left to the page,
 * which leaves first, so it never asks for a document that is gone.
 */
export function useDeleteDocument(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(documentsRoutes.deleteDocument, { params: { documentId } }),
    // Not awaited, so the page leaves at once rather than once the lists are back.
    onSuccess: () => {
      void invalidateLists(queryClient);
    },
  });
}

/** Keeps the document the server answered, and asks again for the lists it shows in. */
function rememberDocument(queryClient: QueryClient, document: FamilyDocument): Promise<void> {
  queryClient.setQueryData(documentQueryKey(document.id), document);
  return invalidateLists(queryClient);
}

async function invalidateLists(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: documentsListQueryKey }),
    queryClient.invalidateQueries({ queryKey: documentsExpiringSoonQueryKey }),
  ]);
}
