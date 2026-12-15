import type { ChatConversation, Member } from "@nothomealone/contracts";

/** General, a family room or a private room, under Rooms. */
export interface RoomEntry {
  readonly kind: "room";
  readonly key: string;
  readonly name: string;
  readonly conversation: ChatConversation;
}

/**
 * A member under People: an active one, with their direct message once there is one, or a removed
 * one whose direct message stays, closed.
 */
export interface PersonEntry {
  readonly kind: "person";
  readonly key: string;
  readonly name: string;
  /** Undefined for someone no longer in the family's list at all. */
  readonly member: Member | undefined;
  readonly conversation: ChatConversation | undefined;
  readonly removed: boolean;
}

export type ListEntry = RoomEntry | PersonEntry;

export interface ConversationListSections {
  readonly rooms: readonly RoomEntry[];
  readonly people: readonly PersonEntry[];
}

/** The member's direct message with another, if they have one. */
export function findDirectMessage(
  conversations: readonly ChatConversation[],
  memberId: string,
): ChatConversation | undefined {
  return conversations.find(
    (conversation) => conversation.kind === "direct" && conversation.memberIds.includes(memberId),
  );
}

export interface ConversationListInput {
  readonly conversations: readonly ChatConversation[];
  /** Every member, removed ones included. */
  readonly members: readonly Member[];
  readonly viewerId: string | undefined;
  /** Whether the member may start a direct message, so everyone is listed, not only those they have one with. */
  readonly canStart: boolean;
  /** What the member typed in Search. */
  readonly query: string;
  /** A room's name as it shows: General's, or its own. */
  readonly roomName: (conversation: ChatConversation) => string;
  /** The text "someone no longer in the family" shows as, for a direct message with nobody known. */
  readonly unknownName: string;
  readonly locale: string;
}

/**
 * The list beside the conversation. Rooms: General first, then the rest by name. People: the active
 * members but the viewer by name (with view only, just those the viewer has a direct message
 * with), then removed members whose direct message stays. Search keeps the entries whose name
 * holds what was typed, whatever the case.
 */
export function conversationListOf(input: ConversationListInput): ConversationListSections {
  const { conversations, members, viewerId, canStart, roomName, unknownName, locale } = input;
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, locale, { sensitivity: "base" });
  const matches = matcherOf(input.query, locale);

  const rooms = conversations
    .filter((conversation) => conversation.kind !== "direct")
    .map((conversation): RoomEntry => ({
      kind: "room",
      key: conversation.id,
      name: roomName(conversation),
      conversation,
    }));
  const general = rooms.filter((room) => room.conversation.kind === "general");
  const others = rooms.filter((room) => room.conversation.kind !== "general").toSorted(byName);

  const active = members
    .filter((member) => member.state === "active" && member.id !== viewerId)
    .map((member): PersonEntry => ({
      kind: "person",
      key: member.id,
      name: member.displayName,
      member,
      conversation: findDirectMessage(conversations, member.id),
      removed: false,
    }))
    .filter((person) => canStart || person.conversation !== undefined)
    .toSorted(byName);
  const listed = new Set(active.map((person) => person.conversation?.id));
  const removed = conversations
    .filter((conversation) => conversation.kind === "direct" && !listed.has(conversation.id))
    .map((conversation): PersonEntry => {
      const otherId = conversation.memberIds.find((memberId) => memberId !== viewerId);
      const member = members.find((candidate) => candidate.id === otherId);
      return {
        kind: "person",
        key: conversation.id,
        name: member?.displayName ?? unknownName,
        member,
        conversation,
        removed: true,
      };
    })
    .toSorted(byName);

  return {
    rooms: [...general, ...others].filter(matches),
    people: [...active, ...removed].filter(matches),
  };
}

/** The entries in the order Alt+↑ and Alt+↓ step through: those with a conversation to open. */
export function openableOf(sections: ConversationListSections): readonly ChatConversation[] {
  return [...sections.rooms, ...sections.people].flatMap((entry) =>
    entry.conversation === undefined ? [] : [entry.conversation],
  );
}

function matcherOf(query: string, locale: string): (entry: ListEntry) => boolean {
  const wanted = query.trim().toLocaleLowerCase(locale);
  if (wanted === "") return () => true;
  return (entry) => entry.name.toLocaleLowerCase(locale).includes(wanted);
}
