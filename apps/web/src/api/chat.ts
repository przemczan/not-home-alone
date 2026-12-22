import {
  chatRoutes,
  type ChatConversation,
  type ChatHistoryClearing,
  type ChatMessage,
  type StoredLink,
} from "@nothomealone/contracts";
import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";
import { callRoute } from "./client.ts";
import { storageUseQueryKey } from "./file-settings.ts";
import { notificationsQueryKey } from "./notifications.ts";

// Every query of chat starts with the module's key, so the live-updates provider refetches them
// all when the module is switched or the member's permission on it changes.

/** The conversations the member sees, General first, then by recent activity. */
export const conversationsQueryKey = ["chat", "conversations"] as const;

/** One conversation, with what the member may do in it. */
export function conversationQueryKey(conversationId: string) {
  return ["chat", "conversation", conversationId] as const;
}

/** Every conversation's messages, whose links a module switch or a permission change can change. */
export const messagesQueryPrefix = ["chat", "messages"] as const;

/** A conversation's messages, page by page from the newest. */
export function messagesQueryKey(conversationId: string) {
  return [...messagesQueryPrefix, conversationId] as const;
}

/** Every conversation's pinned messages. */
export const pinsQueryPrefix = ["chat", "pins"] as const;

/** A conversation's pinned messages, the latest pinned first. */
export function pinsQueryKey(conversationId: string) {
  return [...pinsQueryPrefix, conversationId] as const;
}

/** The member's unread messages over every conversation, which the Chat navigation entry shows. */
export const unreadCountQueryKey = ["chat", "unread-count"] as const;

/** The read positions of a conversation's members, which its messages' Seen by shows. */
export function readPositionsQueryKey(conversationId: string) {
  return ["chat", "read-positions", conversationId] as const;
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

function conversationQuery(conversationId: string) {
  return queryOptions({
    queryKey: conversationQueryKey(conversationId),
    queryFn: () => callRoute(chatRoutes.getConversation, { params: { conversationId } }),
  });
}

function messagesQuery(conversationId: string) {
  return infiniteQueryOptions({
    queryKey: messagesQueryKey(conversationId),
    queryFn: ({ pageParam }) =>
      callRoute(chatRoutes.listMessages, {
        params: { conversationId },
        query: pageParam === undefined ? {} : { cursor: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** A conversation; a private one the member isn't in is `not-found`. */
export function useConversation(conversationId: string) {
  return useQuery(conversationQuery(conversationId));
}

/** A conversation's messages, newest page first; each next page is older. */
export function useMessages(conversationId: string, enabled = true) {
  return useInfiniteQuery({ ...messagesQuery(conversationId), enabled });
}

/** How long a conversation read ahead counts as fresh, so pointing at it again reads nothing. */
const PREFETCH_FRESH_MS = 10_000;

/**
 * Reads a conversation and its newest page of messages ahead, as the member points at it in the
 * list, so it opens at once; opening it still reads both again, as the screen marks read only
 * what it read itself. A failure is the screen's to show when it opens.
 */
export function prefetchConversation(queryClient: QueryClient, conversationId: string): void {
  void queryClient
    .query({ ...conversationQuery(conversationId), staleTime: PREFETCH_FRESH_MS })
    .catch(ignoreFailure);
  void queryClient
    .infiniteQuery({ ...messagesQuery(conversationId), staleTime: PREFETCH_FRESH_MS })
    .catch(ignoreFailure);
}

function ignoreFailure(): void {
  // The screen reads it again as it opens, and shows the failure then.
}

/** Reads the member's unread messages over every conversation they see. */
export async function fetchUnreadCount(): Promise<number> {
  const { count } = await callRoute(chatRoutes.unreadCount);
  return count;
}

/** The member's unread messages over every conversation they see. */
export function useUnreadCount() {
  return useQuery({ queryKey: unreadCountQueryKey, queryFn: fetchUnreadCount });
}

/** The read positions of a conversation's members; one who read nothing has none. */
export function useReadPositions(conversationId: string) {
  return useQuery({
    queryKey: readPositionsQueryKey(conversationId),
    queryFn: () => callRoute(chatRoutes.listReadPositions, { params: { conversationId } }),
  });
}

/**
 * Moves the member's read position in a conversation to a message. The answer goes into the
 * conversation and the list at once, so neither offers it as unread again before a refetch; the
 * unread count over all conversations is the server's to tell, as are the notifications, which
 * reading marks read.
 */
export function useMarkRead(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      callRoute(chatRoutes.markRead, { params: { conversationId }, body: { messageId } }),
    onSuccess: ({ lastReadMessageId, unreadCount }) => {
      const read = (conversation: ChatConversation): ChatConversation => ({
        ...conversation,
        lastReadMessageId,
        unreadCount,
        firstUnreadMessageId: unreadCount === 0 ? null : conversation.firstUnreadMessageId,
      });
      queryClient.setQueryData<ChatConversation>(conversationQueryKey(conversationId), (cached) =>
        cached === undefined ? cached : read(cached),
      );
      queryClient.setQueryData<{ conversations: ChatConversation[] }>(
        conversationsQueryKey,
        (cached) =>
          cached === undefined
            ? cached
            : {
                conversations: cached.conversations.map((conversation) =>
                  conversation.id === conversationId ? read(conversation) : conversation,
                ),
              },
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: unreadCountQueryKey }),
        queryClient.invalidateQueries({ queryKey: notificationsQueryKey }),
      ]);
    },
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

/**
 * Gives the member's direct message with another, making it when they have none; the answer goes
 * into its own query, so it opens without reading it again.
 */
export function useOpenDirectMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      callRoute(chatRoutes.openDirectMessage, { body: { memberId } }),
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationQueryKey(conversation.id), conversation);
      return refreshConversations(queryClient);
    },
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

/** What clearing chat history would take now, measured afresh each time it is asked. */
export function chatHistoryClearingQueryKey(clearing: ChatHistoryClearing) {
  return ["chat", "history-clearing", clearing] as const;
}

/**
 * What clearing chat history would take now, from every conversation of the family. Admins only.
 * Never cached: each confirmation measures again.
 */
export function useChatHistoryClearingSize(clearing: ChatHistoryClearing) {
  return useQuery({
    queryKey: chatHistoryClearingQueryKey(clearing),
    queryFn: () => callRoute(chatRoutes.measureChatHistoryClearing, { query: { clearing } }),
    gcTime: 0,
    staleTime: 0,
  });
}

/**
 * Clears chat history from every conversation, for good, answering what it took. Admins only, with
 * a recent sign-in. Every chat query and the storage use are refetched, as both changed.
 */
export function useClearChatHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (clearing: ChatHistoryClearing) =>
      callRoute(chatRoutes.clearChatHistory, { body: { clearing } }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chat"] }),
        queryClient.invalidateQueries({ queryKey: storageUseQueryKey }),
      ]),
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

/**
 * A message to post: its stored text, mention tokens and all (empty when it has files or a link),
 * the ids of its finished uploads in the order they show, the message it replies to, and its link
 * to another module's item.
 */
export interface NewMessage {
  readonly text: string;
  readonly fileIds?: readonly string[];
  readonly replyToId?: string;
  readonly link?: StoredLink;
}

/**
 * Posts a message as the member; the conversation's messages and its last activity refetch. The
 * server moves the member's read position to their post, so the conversation knows it read.
 */
export function usePostMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ text, fileIds = [], replyToId, link }: NewMessage) =>
      callRoute(chatRoutes.postMessage, {
        params: { conversationId },
        body: {
          ...(text === "" ? {} : { text }),
          ...(fileIds.length === 0 ? {} : { fileIds: [...fileIds] }),
          ...(replyToId === undefined ? {} : { replyToId }),
          ...(link === undefined ? {} : { link }),
        },
      }),
    onSuccess: (posted) => {
      queryClient.setQueryData<ChatConversation>(conversationQueryKey(conversationId), (cached) =>
        cached === undefined ? cached : { ...cached, lastReadMessageId: posted.id },
      );
      return refreshMessages(queryClient, conversationId);
    },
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

/** One of the member's reactions on a message. */
export interface MessageReaction {
  readonly messageId: string;
  readonly emoji: string;
}

/** Gives a message the member's reaction; the client encodes the emoji in the path. */
export function useReact(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, emoji }: MessageReaction) =>
      callRoute(chatRoutes.addReaction, { params: { messageId, emoji } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) }),
  });
}

/** Takes the member's reaction off a message. */
export function useUnreact(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, emoji }: MessageReaction) =>
      callRoute(chatRoutes.removeReaction, { params: { messageId, emoji } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) }),
  });
}

/** A conversation's pinned messages, while `enabled`, as when its pins are open. */
export function usePins(conversationId: string, enabled = true) {
  return useQuery({
    queryKey: pinsQueryKey(conversationId),
    queryFn: () => callRoute(chatRoutes.listPins, { params: { conversationId } }),
    enabled,
  });
}

/** Pins a message for everyone in the conversation. */
export function usePin(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => callRoute(chatRoutes.pinMessage, { params: { messageId } }),
    onSuccess: () => refreshPins(queryClient, conversationId),
  });
}

/** Unpins a message, whoever pinned it. */
export function useUnpin(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      callRoute(chatRoutes.unpinMessage, { params: { messageId } }),
    onSuccess: () => refreshPins(queryClient, conversationId),
  });
}

/** How often, at most, the member's typing is told to the others. */
export const TYPING_SEND_INTERVAL_MS = 3000;

/**
 * Tells the conversation's other members the member is typing, at most once every 3 seconds
 * however often it is called. Nothing waits for it, and a failure is no one's concern: the line
 * only goes a little early.
 */
export function useSendTyping(conversationId: string): () => void {
  const lastSent = useRef<number | undefined>(undefined);
  const { mutate } = useMutation({
    mutationFn: () => callRoute(chatRoutes.sendTyping, { params: { conversationId } }),
  });
  return () => {
    const now = Date.now();
    if (lastSent.current !== undefined && now - lastSent.current < TYPING_SEND_INTERVAL_MS) return;
    lastSent.current = now;
    mutate();
  };
}

/** The conversations, whose names, members and order a change to one can make out of date. */
function refreshConversations(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
}

/** A conversation's messages, and the conversations, ordered by their latest message. */
function refreshMessages(queryClient: QueryClient, conversationId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) }),
    refreshConversations(queryClient),
  ]);
}

/** A conversation's pins, its messages' pin marks, and its pinned count. */
function refreshPins(queryClient: QueryClient, conversationId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: pinsQueryKey(conversationId) }),
    queryClient.invalidateQueries({ queryKey: messagesQueryKey(conversationId) }),
    queryClient.invalidateQueries({ queryKey: conversationQueryKey(conversationId) }),
  ]);
}
