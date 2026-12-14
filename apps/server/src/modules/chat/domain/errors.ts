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

/** A reaction with an emoji outside the fixed set the app ships with, which the contracts hold. */
export class UnknownReaction extends ChatError {
  constructor() {
    super("Only an emoji of the reaction set may be given.");
  }
}
