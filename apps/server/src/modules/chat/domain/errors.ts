/** Every error chat's rules raise, which its HTTP adapter answers as a problem. */
export abstract class ChatError extends Error {}

/** The conversation is unknown, another family's, or one the caller doesn't see. */
export class ConversationNotFound extends ChatError {
  constructor() {
    super("No conversation you see has this id.");
  }
}

/** The message is unknown, in a conversation the caller doesn't see, or deleted where it must not be. */
export class MessageNotFound extends ChatError {
  constructor() {
    super("No message you see has this id.");
  }
}

/**
 * The file is unknown, of a deleted message, or in a conversation the caller doesn't see, as one
 * that isn't there for a Parent or an admin too.
 */
export class ChatFileNotFound extends ChatError {
  constructor() {
    super("No file you see has this id.");
  }
}

/** The caller sees the conversation or message but may not do this to it. */
export class ChatActionRefused extends ChatError {}

/** The conversation takes no new messages: a direct message whose other member was removed. */
export class ConversationClosed extends ChatError {
  constructor() {
    super("The other member was removed, so this conversation takes no new messages.");
  }
}

/** A member picked is unknown, of another family, or removed. */
export class MemberNotFound extends ChatError {
  constructor() {
    super("A member picked isn't a member of the family.");
  }
}

/** A room's name, a message's text, or the members picked break the rules. */
export class InvalidChatInput extends ChatError {}

/** Why a message's content is refused, as a `validation-failed` problem's reason. */
export type MessageContentRefusal = "message-empty" | "too-many-files" | "duplicate-file";

/** A message's text or files break the rules; `reason` says which. */
export class InvalidMessageContent extends InvalidChatInput {
  readonly reason: MessageContentRefusal;

  constructor(reason: MessageContentRefusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Why a poll posted is refused, as a `validation-failed` problem's reason. */
export type PollRefusal =
  "poll-question" | "poll-options" | "poll-option" | "poll-option-twice" | "poll-alone";

/** A poll posted breaks the rules; `reason` says which. */
export class InvalidPoll extends InvalidChatInput {
  readonly reason: PollRefusal;

  constructor(reason: PollRefusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Why a vote is refused, as a `validation-failed` problem's reason. */
export type VoteRefusal = "poll-one-choice" | "poll-option-unknown";

/** A vote chooses what its poll doesn't take; `reason` says how. */
export class InvalidVote extends InvalidChatInput {
  readonly reason: VoteRefusal;

  constructor(reason: VoteRefusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** The poll takes no votes, as it was closed. */
export class PollClosed extends ChatError {
  constructor() {
    super("This poll is closed, so it takes no more votes.");
  }
}

/**
 * A file attached isn't the caller's own finished, unexpired upload, or is attached already; the
 * message isn't posted.
 */
export class FileNotUsable extends ChatError {
  constructor() {
    super("A file attached isn't one you uploaded, or was attached already. Attach it again.");
  }
}

/**
 * A link the sender doesn't see as available: an unknown module, one with no link target, one
 * switched off or that they have none on, or an item gone or private to someone else. The message
 * isn't posted, and the sender learns no more than they could already see.
 */
export class LinkNotAvailable extends ChatError {
  constructor() {
    super("The linked item isn't available to you.");
  }
}

/** A reaction with an emoji outside the fixed set the app ships with, which the contracts hold. */
export class UnknownReaction extends ChatError {
  constructor() {
    super("Only an emoji of the reaction set may be given.");
  }
}
