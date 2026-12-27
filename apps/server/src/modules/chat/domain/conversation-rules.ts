import { isFamilyWide, type Conversation, type ConversationKind } from "./conversation.ts";
import { isDeleted, type Message } from "./message.ts";
import type { Poll } from "./poll.ts";

/**
 * Who may do what in chat (docs/chat/spec.md#who-may-do-what,
 * docs/chat/decisions/0007-edit-and-delete.md): the one place the rules live, which the services
 * enforce and the responses' `can` flags show.
 */

/** A member's permission on chat (docs/modules/decisions/0009-none-hides-the-module.md). */
export type ChatPermission = "none" | "view" | "edit";

/** The member who reads or changes chat, with their permission on it now. */
export interface ChatActor {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
  readonly permission: ChatPermission;
}

/** A conversation as the rules need it, with whether it is closed now. */
export type RuledConversation = Pick<Conversation, "kind" | "createdBy" | "memberIds"> & {
  readonly closed: boolean;
};

type RuledMessage = Pick<Message, "authorId" | "deletedAt">;

/** A message with its poll, or null for none, which decides whether it may be edited. */
type RuledMessageWithPoll = RuledMessage & { readonly poll: Pick<Poll, "closed"> | null };

function mayEdit(actor: ChatActor): boolean {
  return actor.permission === "edit";
}

function isParentOrAdmin(actor: ChatActor): boolean {
  return actor.role === "parent" || actor.isAdmin;
}

function isMemberOf(actor: ChatActor, conversation: RuledConversation): boolean {
  return conversation.memberIds.includes(actor.memberId);
}

function isCreatorOf(actor: ChatActor, conversation: RuledConversation): boolean {
  return conversation.createdBy === actor.memberId;
}

/**
 * Whether the member sees the conversation: everyone with view sees General and family rooms, and
 * only its members a private room or direct message, never a Parent or admin outside it.
 */
export function maySee(actor: ChatActor, conversation: RuledConversation): boolean {
  if (actor.permission === "none") return false;
  return isFamilyWide(conversation) || isMemberOf(actor, conversation);
}

/**
 * What a member's assistant may reach (docs/integrations/assistants.md#actions). A list of its own,
 * so a new kind of conversation stays out until it is added here.
 */
const ASSISTANT_KINDS: readonly ConversationKind[] = ["general", "family-room"];

/** Whether the member's assistant sees it: never a private room or direct message, even theirs. */
export function assistantMaySee(actor: ChatActor, conversation: RuledConversation): boolean {
  return ASSISTANT_KINDS.includes(conversation.kind) && maySee(actor, conversation);
}

export function mayPost(actor: ChatActor, conversation: RuledConversation): boolean {
  return mayEdit(actor) && maySee(actor, conversation) && !conversation.closed;
}

/** A family room by anyone with edit; a private room by its creator while still a member. */
export function mayRename(actor: ChatActor, conversation: RuledConversation): boolean {
  if (!mayEdit(actor) || !maySee(actor, conversation)) return false;
  if (conversation.kind === "family-room") return true;
  if (conversation.kind === "private-room") return isCreatorOf(actor, conversation);
  return false;
}

/**
 * A family room by its creator, a Parent or an admin; a private room by its creator while still a
 * member. General and direct messages never.
 */
export function mayDelete(actor: ChatActor, conversation: RuledConversation): boolean {
  if (!mayEdit(actor) || !maySee(actor, conversation)) return false;
  if (conversation.kind === "family-room") {
    return isCreatorOf(actor, conversation) || isParentOrAdmin(actor);
  }
  if (conversation.kind === "private-room") return isCreatorOf(actor, conversation);
  return false;
}

/** Any member of a private room with edit. */
export function mayAddMembers(actor: ChatActor, conversation: RuledConversation): boolean {
  return mayEdit(actor) && conversation.kind === "private-room" && isMemberOf(actor, conversation);
}

/** Any member of a private room with edit; nobody leaves General, a family room or a direct message. */
export function mayLeave(actor: ChatActor, conversation: RuledConversation): boolean {
  return mayEdit(actor) && conversation.kind === "private-room" && isMemberOf(actor, conversation);
}

/**
 * Its author only, at any time, even in a closed conversation; never a deleted message, nor a poll,
 * whose votes answer the question as it was asked.
 */
export function mayEditMessage(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessageWithPoll,
): boolean {
  return (
    mayEdit(actor) &&
    maySee(actor, conversation) &&
    message.authorId === actor.memberId &&
    !isDeleted(message) &&
    message.poll === null
  );
}

/**
 * Its author; in General and family rooms also a Parent or an admin. Whether the message is
 * deleted already is left out: deleting it again changes nothing.
 */
export function mayDeleteMessage(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  if (!mayEdit(actor) || !maySee(actor, conversation)) return false;
  if (message.authorId === actor.memberId) return true;
  return isFamilyWide(conversation) && isParentOrAdmin(actor);
}

/**
 * Clearing chat history, from every conversation, private rooms and direct messages included: an
 * admin only, with view, as the route gate asks (docs/chat/spec.md#clearing-chat-history).
 */
export function mayClearHistory(actor: ChatActor): boolean {
  return actor.isAdmin && actor.permission !== "none";
}

/**
 * Replying to, reacting to and pinning or unpinning a message all take what posting does: edit, a
 * conversation seen and not closed. Never a deleted message; any member may unpin any pin.
 */
function mayActOnMessage(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  return mayPost(actor, conversation) && !isDeleted(message);
}

export function mayReply(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  return mayActOnMessage(actor, conversation, message);
}

/** Giving a reaction, or taking one's own off. */
export function mayReact(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  return mayActOnMessage(actor, conversation, message);
}

/** Pinning, or unpinning whoever pinned it. */
export function mayPin(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  return mayActOnMessage(actor, conversation, message);
}

/** Voting in its poll, or taking one's vote back; whether the poll is open is left out. */
export function mayVote(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  return mayActOnMessage(actor, conversation, message);
}

/**
 * Closing its poll: whoever may delete the message, so its author in a closed direct message too;
 * never a deleted one. Whether it is closed already is left out: closing it again changes nothing.
 */
export function mayClosePoll(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
): boolean {
  return mayDeleteMessage(actor, conversation, message) && !isDeleted(message);
}

/** Telling the others one is typing takes what posting does. */
export function mayType(actor: ChatActor, conversation: RuledConversation): boolean {
  return mayPost(actor, conversation);
}

export interface ConversationCan {
  readonly post: boolean;
  readonly rename: boolean;
  readonly delete: boolean;
  readonly addMembers: boolean;
  readonly leave: boolean;
}

/** What the member may do with the conversation, as its `can` flags show it. */
export function conversationCan(
  actor: ChatActor,
  conversation: RuledConversation,
): ConversationCan {
  return {
    post: mayPost(actor, conversation),
    rename: mayRename(actor, conversation),
    delete: mayDelete(actor, conversation),
    addMembers: mayAddMembers(actor, conversation),
    leave: mayLeave(actor, conversation),
  };
}

export interface MessageCan {
  readonly edit: boolean;
  readonly delete: boolean;
  readonly reply: boolean;
  readonly react: boolean;
  readonly pin: boolean;
}

/** What the member may do with the message, as its `can` flags show it: nothing once deleted. */
export function messageCan(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessageWithPoll,
): MessageCan {
  return {
    edit: mayEditMessage(actor, conversation, message),
    delete: !isDeleted(message) && mayDeleteMessage(actor, conversation, message),
    reply: mayReply(actor, conversation, message),
    react: mayReact(actor, conversation, message),
    pin: mayPin(actor, conversation, message),
  };
}

export interface PollCan {
  readonly vote: boolean;
  readonly close: boolean;
}

/** What the member may do with the message's poll, as its `can` flags show it: nothing once closed. */
export function pollCan(
  actor: ChatActor,
  conversation: RuledConversation,
  message: RuledMessage,
  poll: Pick<Poll, "closed">,
): PollCan {
  const open = poll.closed === null;
  return {
    vote: open && mayVote(actor, conversation, message),
    close: open && mayClosePoll(actor, conversation, message),
  };
}
