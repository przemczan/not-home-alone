import { chatRoutes, type ChatMessage } from "@nothomealone/contracts";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { callRoute } from "./client.ts";

// Every query of chat starts with the module's key, so the live-updates provider refetches them
// all when the module is switched or the member's permission on it changes.

/** The conversations the member sees, General first, then by recent activity. */
export const conversationsQueryKey = ["chat", "conversations"] as const;

/** One conversation, with what the member may do in it. */
export function conversationQueryKey(conversationId: string) {
  return ["chat", "conversation", conversationId] as const;
}

/** A conversation's messages, page by page from the newest. */
export function messagesQueryKey(conversationId: string) {
  return ["chat", "messages", conversationId] as const;
}

/** One page of a conversation's messages, as the server answers it. */
interface MessagesPage {
  readonly messages: ChatMessage[];
  readonly nextCursor: string | null;
}

/** The messages of every page loaded so far, oldest first, as the conversation shows them. */
export function messagesOf(data: InfiniteData<MessagesPage> | undefined): ChatMessage[] {
  return (data?.pages.flatMap((page) => page.messages) ?? []).toReversed();
}

/** The conversations the member sees; General is made on first use. */
export function useConversations() {
  return useQuery({
    queryKey: conversationsQueryKey,
    queryFn: () => callRoute(chatRoutes.listConversations),
  });
}

/** A conversation; a private one the member isn't in is `not-found`. */
export function useConversation(conversationId: string) {
  return useQuery({
    queryKey: conversationQueryKey(conversationId),
    queryFn: () => callRoute(chatRoutes.getConversation, { params: { conversationId } }),
  });
}

/** A conversation's messages, newest page first; each next page is older. */
export function useMessages(conversationId: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: messagesQueryKey(conversationId),
    queryFn: ({ pageParam }) =>
      callRoute(chatRoutes.listMessages, {
        params: { conversationId },
        query: pageParam === undefined ? {} : { cursor: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}

/** Makes a family room, which everyone with view sees. */
export function useCreateRoom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => callRoute(chatRoutes.createRoom, { body: { name } }),
    onSuccess: () => refreshConversations(queryClient),
  });
}

/** A private room's name, and the members besides the member making it. */
export interface NewPrivateRoom {
  readonly name: string;
  readonly memberIds: readonly string[];
}

/** Makes a private room with the member and the members picked. */
export function useCreatePrivateRoom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, memberIds }: NewPrivateRoom) =>
      callRoute(chatRoutes.createPrivateRoom, { body: { name, memberIds: [...memberIds] } }),
    onSuccess: () => refreshConversations(queryClient),
  });
}

/** Gives the member's direct message with another, making it when they have none. */
export function useOpenDirectMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      callRoute(chatRoutes.openDirectMessage, { body: { memberId } }),
    onSuccess: () => refreshConversations(queryClient),
  });
}

/** Renames a room. */
export function useRenameConversation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      callRoute(chatRoutes.renameConversation, { params: { conversationId }, body: { name } }),
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationQueryKey(conversationId), conversation);
      return refreshConversations(queryClient);
    },
  });
}

/**
 * Deletes a room with its messages. Its own queries are left alone: refetched, they would show it
 * as not found before its screen leads back to the conversations.
 */
export function useDeleteConversation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(chatRoutes.deleteConversation, { params: { conversationId } }),
    onSuccess: () => refreshConversations(queryClient),
  });
}

/** Adds members to a private room. */
export function useAddMembers(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberIds: readonly string[]) =>
      callRoute(chatRoutes.addMembers, {
        params: { conversationId },
        body: { memberIds: [...memberIds] },
      }),
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationQueryKey(conversationId), conversation);
      return refreshConversations(queryClient);
    },
  });
}

/** Takes the member out of a private room; as with a delete, its own queries are left alone. */
export function useLeaveConversation(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(chatRoutes.leaveConversation, { params: { conversationId } }),
    onSuccess: () => refreshConversations(queryClient),
  });
}

/** Posts a message as the member; the conversation's messages and its last activity refetch. */
export function usePostMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      callRoute(chatRoutes.postMessage, { params: { conversationId }, body: { text } }),
    onSuccess: () => refreshMessages(queryClient, conversationId),
  });
}

/** Changes the text of one of the member's own messages. */
export function useEditMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, text }: { readonly messageId: string; readonly text: string }) =>
      callRoute(chatRoutes.editMessage, { params: { messageId }, body: { text } }),
    onSuccess: () => refreshMessages(queryClient, conversationId),
  });
}

/** Deletes a message, which then shows as Message deleted. */
export function useDeleteMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      callRoute(chatRoutes.deleteMessage, { params: { messageId } }),
    onSuccess: () => refreshMessages(queryClient, conversationId),
  });
}

/** The conversations, whose names, members and order a change to one can make out of date. */
function refreshConversations(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
}

/** A conversation's messages, and the conversations, ordered by their latest message. */
function refreshMessages(queryClient: ReturnType<typeof useQueryClient>, conversationId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) }),
    refreshConversations(queryClient),
  ]);
}
